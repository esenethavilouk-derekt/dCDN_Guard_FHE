pragma solidity ^0.8.24;
import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract DCDNGuardFHE is SepoliaConfig {
    using FHE for euint32;
    using FHE for ebool;

    address public owner;
    mapping(address => bool) public providers;
    bool public paused;
    uint256 public cooldownSeconds;
    mapping(address => uint256) public lastSubmissionTime;
    mapping(address => uint256) public lastDecryptionRequestTime;
    uint256 public currentBatchId;
    mapping(uint256 => bool) public batchClosed;
    mapping(uint256 => euint32) public encryptedBatchScore;
    mapping(uint256 => uint256) public batchRequestCount;
    mapping(uint256 => uint256) public batchDecryptionRequests;
    mapping(uint256 => mapping(address => uint256)) public userRequestCountInBatch;
    mapping(uint256 => mapping(address => uint256)) public userDecryptionRequestsInBatch;

    struct DecryptionContext {
        uint256 batchId;
        bytes32 stateHash;
        bool processed;
    }
    mapping(uint256 => DecryptionContext) public decryptionContexts;

    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event ProviderAdded(address indexed provider);
    event ProviderRemoved(address indexed provider);
    event ContractPaused();
    event ContractUnpaused();
    event CooldownSecondsUpdated(uint256 indexed oldCooldownSeconds, uint256 indexed newCooldownSeconds);
    event BatchOpened(uint256 indexed batchId);
    event BatchClosed(uint256 indexed batchId);
    event RequestSubmitted(address indexed user, uint256 indexed batchId, euint32 encryptedRequestType, euint32 encryptedRequestCount);
    event DecryptionRequested(uint256 indexed requestId, uint256 indexed batchId);
    event DecryptionCompleted(uint256 indexed requestId, uint256 indexed batchId, uint256 decryptedBatchScore);

    error NotOwner();
    error NotProvider();
    error Paused();
    error CooldownActive();
    error BatchClosedOrInvalid();
    error InvalidBatchId();
    error ReplayAttempt();
    error StateMismatch();
    error InvalidProof();
    error NotInitialized();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyProvider() {
        if (!providers[msg.sender]) revert NotProvider();
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert Paused();
        _;
    }

    constructor() {
        owner = msg.sender;
        providers[owner] = true;
        cooldownSeconds = 60;
        currentBatchId = 1;
        emit ProviderAdded(owner);
        emit BatchOpened(currentBatchId);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        address previousOwner = owner;
        owner = newOwner;
        emit OwnershipTransferred(previousOwner, newOwner);
    }

    function addProvider(address provider) external onlyOwner {
        providers[provider] = true;
        emit ProviderAdded(provider);
    }

    function removeProvider(address provider) external onlyOwner {
        providers[provider] = false;
        emit ProviderRemoved(provider);
    }

    function pause() external onlyOwner whenNotPaused {
        paused = true;
        emit ContractPaused();
    }

    function unpause() external onlyOwner {
        paused = false;
        emit ContractUnpaused();
    }

    function setCooldownSeconds(uint256 newCooldownSeconds) external onlyOwner {
        uint256 oldCooldownSeconds = cooldownSeconds;
        cooldownSeconds = newCooldownSeconds;
        emit CooldownSecondsUpdated(oldCooldownSeconds, newCooldownSeconds);
    }

    function openNewBatch() external onlyOwner {
        currentBatchId++;
        batchClosed[currentBatchId] = false;
        emit BatchOpened(currentBatchId);
    }

    function closeBatch(uint256 batchId) external onlyOwner {
        if (batchId != currentBatchId) revert InvalidBatchId();
        if (batchClosed[batchId]) revert BatchClosedOrInvalid();
        batchClosed[batchId] = true;
        emit BatchClosed(batchId);
    }

    function _initIfNeeded() internal {
        euint32(0); // Ensures FHE library is initialized
    }

    function _hashCiphertexts(bytes32[] memory cts) internal pure returns (bytes32) {
        return keccak256(abi.encode(cts, address(this)));
    }

    function _requireInitialized() internal view {
        if (!FHE.isInitialized()) revert NotInitialized();
    }

    function submitRequest(
        euint32 encryptedRequestType,
        euint32 encryptedRequestCount
    ) external onlyProvider whenNotPaused {
        if (block.timestamp < lastSubmissionTime[msg.sender] + cooldownSeconds) {
            revert CooldownActive();
        }
        if (batchClosed[currentBatchId]) revert BatchClosedOrInvalid();

        lastSubmissionTime[msg.sender] = block.timestamp;
        userRequestCountInBatch[currentBatchId][msg.sender]++;

        // Initialize encryptedBatchScore if it's the first request in this batch
        if (batchRequestCount[currentBatchId] == 0) {
            encryptedBatchScore[currentBatchId] = encryptedRequestCount;
        } else {
            encryptedBatchScore[currentBatchId] = encryptedBatchScore[currentBatchId].add(encryptedRequestCount);
        }
        batchRequestCount[currentBatchId]++;

        emit RequestSubmitted(msg.sender, currentBatchId, encryptedRequestType, encryptedRequestCount);
    }

    function requestBatchScoreDecryption(uint256 batchId) external onlyProvider whenNotPaused {
        if (block.timestamp < lastDecryptionRequestTime[msg.sender] + cooldownSeconds) {
            revert CooldownActive();
        }
        if (batchClosed[batchId] == false) revert BatchClosedOrInvalid(); // Batch must be closed for decryption
        if (batchRequestCount[batchId] == 0) revert InvalidBatchId(); // Batch must have requests

        lastDecryptionRequestTime[msg.sender] = block.timestamp;
        userDecryptionRequestsInBatch[batchId][msg.sender]++;

        euint32 memory score = encryptedBatchScore[batchId];
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(score);

        bytes32 stateHash = _hashCiphertexts(cts);
        uint256 requestId = FHE.requestDecryption(cts, this.myCallback.selector);

        decryptionContexts[requestId] = DecryptionContext({
            batchId: batchId,
            stateHash: stateHash,
            processed: false
        });

        emit DecryptionRequested(requestId, batchId);
    }

    function myCallback(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        if (decryptionContexts[requestId].processed) revert ReplayAttempt();
        // Security: Replay protection prevents processing the same decryption request multiple times.

        uint256 batchId = decryptionContexts[requestId].batchId;
        euint32 memory currentScore = encryptedBatchScore[batchId];
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(currentScore);
        bytes32 currentHash = _hashCiphertexts(cts);

        if (currentHash != decryptionContexts[requestId].stateHash) revert StateMismatch();
        // Security: State hash verification ensures that the ciphertexts used for decryption
        // match the ciphertexts that were present when the decryption was requested.
        // This prevents scenarios where ciphertexts might have changed before decryption.

        if (!FHE.checkSignatures(requestId, cleartexts, proof)) revert InvalidProof();

        uint256 decryptedBatchScore = abi.decode(cleartexts, (uint256));
        decryptionContexts[requestId].processed = true;

        emit DecryptionCompleted(requestId, batchId, decryptedBatchScore);
    }
}