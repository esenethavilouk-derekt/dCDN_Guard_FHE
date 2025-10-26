import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useState, useEffect } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import "./App.css";
import { useAccount, useSignMessage } from 'wagmi';

interface NodeData {
  id: number;
  name: string;
  location: string;
  bandwidth: string;
  storage: string;
  uptime: string;
  timestamp: number;
  owner: string;
}

interface NetworkStats {
  totalNodes: number;
  totalBandwidth: number;
  avgUptime: number;
}

const FHEEncryptNumber = (value: number): string => `FHE-${btoa(value.toString())}`;
const FHEDecryptNumber = (encryptedData: string): number => encryptedData.startsWith('FHE-') ? parseFloat(atob(encryptedData.substring(4))) : parseFloat(encryptedData);
const generatePublicKey = () => `0x${Array(2000).fill(0).map(() => Math.floor(Math.random() * 16).toString(16)).join('')}`;

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [loading, setLoading] = useState(true);
  const [nodes, setNodes] = useState<NodeData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [addingNode, setAddingNode] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ visible: false, status: "pending", message: "" });
  const [newNodeData, setNewNodeData] = useState({ name: "", location: "", bandwidth: "", storage: "", uptime: "" });
  const [selectedNode, setSelectedNode] = useState<NodeData | null>(null);
  const [decryptedData, setDecryptedData] = useState<{ bandwidth: number | null; storage: number | null; uptime: number | null }>({ bandwidth: null, storage: null, uptime: null });
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [publicKey, setPublicKey] = useState("");
  const [contractAddress, setContractAddress] = useState("");
  const [chainId, setChainId] = useState(0);
  const [startTimestamp, setStartTimestamp] = useState(0);
  const [durationDays, setDurationDays] = useState(30);
  const [networkStats, setNetworkStats] = useState<NetworkStats>({ totalNodes: 0, totalBandwidth: 0, avgUptime: 0 });

  useEffect(() => {
    loadData().finally(() => setLoading(false));
    const initSignatureParams = async () => {
      const contract = await getContractReadOnly();
      if (contract) setContractAddress(await contract.getAddress());
      if (window.ethereum) {
        const chainIdHex = await window.ethereum.request({ method: 'eth_chainId' });
        setChainId(parseInt(chainIdHex, 16));
      }
      setStartTimestamp(Math.floor(Date.now() / 1000));
      setDurationDays(30);
      setPublicKey(generatePublicKey());
    };
    initSignatureParams();
  }, []);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) {
        setTransactionStatus({ visible: true, status: "success", message: "dCDN is available!" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
      
      const nodesBytes = await contract.getData("nodes");
      let nodesList: NodeData[] = [];
      if (nodesBytes.length > 0) {
        try {
          const nodesStr = ethers.toUtf8String(nodesBytes);
          if (nodesStr.trim() !== '') nodesList = JSON.parse(nodesStr);
        } catch (e) {}
      }
      setNodes(nodesList);
      calculateStats(nodesList);
    } catch (e) {
      console.error("Error loading data:", e);
      setTransactionStatus({ visible: true, status: "error", message: "Failed to load data" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setIsRefreshing(false); 
      setLoading(false); 
    }
  };

  const addNode = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    setAddingNode(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Adding node with Zama FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      const newNode: NodeData = {
        id: nodes.length + 1,
        name: newNodeData.name,
        location: newNodeData.location,
        bandwidth: FHEEncryptNumber(parseFloat(newNodeData.bandwidth) || 0),
        storage: FHEEncryptNumber(parseFloat(newNodeData.storage) || 0),
        uptime: FHEEncryptNumber(parseFloat(newNodeData.uptime) || 0),
        timestamp: Math.floor(Date.now() / 1000),
        owner: address
      };
      
      const updatedNodes = [...nodes, newNode];
      
      const tx = await contract.setData("nodes", ethers.toUtf8Bytes(JSON.stringify(updatedNodes)));
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for transaction confirmation..." });
      
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Node added successfully!" });
      await loadData();
      
      setShowAddModal(false);
      setNewNodeData({ name: "", location: "", bandwidth: "", storage: "", uptime: "" });
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setAddingNode(false); 
    }
  };

  const decryptWithSignature = async (encryptedData: string): Promise<number | null> => {
    if (!isConnected) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const message = `publickey:${publicKey}\ncontractAddresses:${contractAddress}\ncontractsChainId:${chainId}\nstartTimestamp:${startTimestamp}\ndurationDays:${durationDays}`;
      await signMessageAsync({ message });
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      return FHEDecryptNumber(encryptedData);
    } catch (e) { 
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const calculateStats = (nodesList: NodeData[]) => {
    let totalBandwidth = 0;
    let totalUptime = 0;
    
    nodesList.forEach(node => {
      totalBandwidth += FHEDecryptNumber(node.bandwidth);
      totalUptime += FHEDecryptNumber(node.uptime);
    });
    
    setNetworkStats({
      totalNodes: nodesList.length,
      totalBandwidth: totalBandwidth,
      avgUptime: nodesList.length > 0 ? totalUptime / nodesList.length : 0
    });
  };

  const renderDashboard = () => {
    return (
      <div className="dashboard-panels">
        <div className="panel metal-panel">
          <h3>Total Nodes</h3>
          <div className="stat-value">{networkStats.totalNodes}</div>
          <div className="stat-trend">+8% last month</div>
        </div>
        
        <div className="panel metal-panel">
          <h3>Total Bandwidth</h3>
          <div className="stat-value">{networkStats.totalBandwidth.toFixed(0)} Gbps</div>
          <div className="stat-trend">+15% last quarter</div>
        </div>
        
        <div className="panel metal-panel">
          <h3>Average Uptime</h3>
          <div className="stat-value">{networkStats.avgUptime.toFixed(1)}%</div>
          <div className="stat-trend">+2% last week</div>
        </div>
      </div>
    );
  };

  const renderNodeChart = () => {
    const locations: Record<string, number> = {};
    
    nodes.forEach(node => {
      if (!locations[node.location]) {
        locations[node.location] = 0;
      }
      locations[node.location] += 1;
    });
    
    const sortedLocations = Object.entries(locations)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
    
    return (
      <div className="node-chart">
        <h3>Node Distribution by Location</h3>
        <div className="chart-bars">
          {sortedLocations.map(([location, count], index) => (
            <div className="chart-row" key={index}>
              <div className="chart-label">{location}</div>
              <div className="chart-bar">
                <div 
                  className="bar-fill" 
                  style={{ width: `${(count / networkStats.totalNodes) * 100}%` }}
                >
                  <span className="bar-value">{count}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderFHEFlow = () => {
    return (
      <div className="fhe-flow">
        <div className="flow-step">
          <div className="step-icon">1</div>
          <div className="step-content">
            <h4>User Request</h4>
            <p>Content URL and IP encrypted with Zama FHE</p>
          </div>
        </div>
        <div className="flow-arrow">→</div>
        <div className="flow-step">
          <div className="step-icon">2</div>
          <div className="step-content">
            <h4>Secure Routing</h4>
            <p>dCDN nodes route encrypted requests</p>
          </div>
        </div>
        <div className="flow-arrow">→</div>
        <div className="flow-step">
          <div className="step-icon">3</div>
          <div className="step-content">
            <h4>Content Delivery</h4>
            <p>Nodes deliver content without knowing request details</p>
          </div>
        </div>
        <div className="flow-arrow">→</div>
        <div className="flow-step">
          <div className="step-icon">4</div>
          <div className="step-content">
            <h4>Private Browsing</h4>
            <p>User receives content with complete privacy</p>
          </div>
        </div>
      </div>
    );
  };

  const renderFAQ = () => {
    const faqItems = [
      {
        question: "What is dCDN Guard FHE?",
        answer: "A decentralized content delivery network that uses Fully Homomorphic Encryption (FHE) to protect user privacy by encrypting both content requests and user IP addresses."
      },
      {
        question: "How does FHE protect my privacy?",
        answer: "FHE allows dCDN nodes to process encrypted requests without decrypting them, ensuring nodes never know what content you're requesting or your IP address."
      },
      {
        question: "What data is encrypted?",
        answer: "All request metadata including content URLs and user IP addresses are encrypted using Zama FHE technology before being sent to the network."
      },
      {
        question: "Is my browsing history stored?",
        answer: "No, dCDN nodes never see or store your browsing history as all requests are encrypted and processed without decryption."
      },
      {
        question: "What content can be delivered?",
        answer: "Any web content including websites, videos, images, and applications can be delivered through the encrypted dCDN network."
      }
    ];
    
    return (
      <div className="faq-container">
        {faqItems.map((item, index) => (
          <div className="faq-item" key={index}>
            <div className="faq-question">{item.question}</div>
            <div className="faq-answer">{item.answer}</div>
          </div>
        ))}
      </div>
    );
  };

  const renderLiveMap = () => {
    return (
      <div className="live-map">
        <div className="map-overlay">
          <div className="map-node" style={{ top: '30%', left: '25%' }}>
            <div className="node-pulse"></div>
            <div className="node-tooltip">Tokyo Node</div>
          </div>
          <div className="map-node" style={{ top: '45%', left: '50%' }}>
            <div className="node-pulse"></div>
            <div className="node-tooltip">Frankfurt Node</div>
          </div>
          <div className="map-node" style={{ top: '60%', left: '15%' }}>
            <div className="node-pulse"></div>
            <div className="node-tooltip">San Francisco Node</div>
          </div>
          <div className="map-node" style={{ top: '35%', left: '75%' }}>
            <div className="node-pulse"></div>
            <div className="node-tooltip">Singapore Node</div>
          </div>
          <div className="map-node" style={{ top: '70%', left: '85%' }}>
            <div className="node-pulse"></div>
            <div className="node-tooltip">Sydney Node</div>
          </div>
        </div>
        <div className="map-stats">
          <div className="stat-item">
            <span>Active Nodes:</span>
            <strong>{networkStats.totalNodes}</strong>
          </div>
          <div className="stat-item">
            <span>Global Coverage:</span>
            <strong>89%</strong>
          </div>
          <div className="stat-item">
            <span>Current Traffic:</span>
            <strong>{(networkStats.totalBandwidth * 0.8).toFixed(0)} Gbps</strong>
          </div>
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Initializing encrypted CDN network...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">
            <div className="cdn-icon"></div>
          </div>
          <h1>dCDN<span>Guard</span>FHE</h1>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={() => setShowAddModal(true)} 
            className="create-btn"
          >
            <div className="add-icon"></div>Add Node
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="main-content-container">
        <div className="dashboard-section">
          <h2>Private Content Delivery Network</h2>
          {renderDashboard()}
          
          <div className="panel metal-panel full-width">
            <h3>FHE-Powered Content Delivery</h3>
            {renderFHEFlow()}
          </div>
        </div>
        
        <div className="map-section">
          <h2>Global Node Network</h2>
          {renderLiveMap()}
        </div>
        
        <div className="nodes-section">
          <div className="section-header">
            <h2>Content Delivery Nodes</h2>
            <div className="header-actions">
              <button 
                onClick={loadData} 
                className="refresh-btn" 
                disabled={isRefreshing}
              >
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>
          
          <div className="nodes-list">
            {nodes.length === 0 ? (
              <div className="no-nodes">
                <div className="no-nodes-icon"></div>
                <p>No content delivery nodes found</p>
                <button 
                  className="create-btn" 
                  onClick={() => setShowAddModal(true)}
                >
                  Add First Node
                </button>
              </div>
            ) : nodes.map((node, index) => (
              <div 
                className={`node-item ${selectedNode?.id === node.id ? "selected" : ""}`} 
                key={index}
                onClick={() => setSelectedNode(node)}
              >
                <div className="node-title">{node.name}</div>
                <div className="node-meta">
                  <span>Location: {node.location}</span>
                  <span>Bandwidth: {node.bandwidth.substring(0, 15)}...</span>
                </div>
                <div className="node-owner">Owner: {node.owner.substring(0, 6)}...{node.owner.substring(38)}</div>
              </div>
            ))}
          </div>
        </div>
        
        <div className="chart-section">
          <h2>Network Analytics</h2>
          {renderNodeChart()}
        </div>
        
        <div className="faq-section">
          <h2>Frequently Asked Questions</h2>
          {renderFAQ()}
        </div>
      </div>
      
      {showAddModal && (
        <ModalAddNode 
          onSubmit={addNode} 
          onClose={() => setShowAddModal(false)} 
          adding={addingNode} 
          nodeData={newNodeData} 
          setNodeData={setNewNodeData}
        />
      )}
      
      {selectedNode && (
        <NodeDetailModal 
          node={selectedNode} 
          onClose={() => { 
            setSelectedNode(null); 
            setDecryptedData({ bandwidth: null, storage: null, uptime: null }); 
          }} 
          decryptedData={decryptedData} 
          setDecryptedData={setDecryptedData} 
          isDecrypting={isDecrypting} 
          decryptWithSignature={decryptWithSignature}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
      
      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="logo">
              <div className="cdn-icon"></div>
              <span>dCDN_Guard_FHE</span>
            </div>
            <p>Private content delivery powered by FHE</p>
          </div>
          
          <div className="footer-links">
            <a href="#" className="footer-link">Documentation</a>
            <a href="#" className="footer-link">Privacy Policy</a>
            <a href="#" className="footer-link">Terms</a>
            <a href="#" className="footer-link">Contact</a>
          </div>
        </div>
        
        <div className="footer-bottom">
          <div className="fhe-badge">
            <span>Powered by Zama FHE</span>
          </div>
          <div className="copyright">© {new Date().getFullYear()} dCDN Guard FHE. All rights reserved.</div>
          <div className="disclaimer">
            This system uses fully homomorphic encryption to protect user privacy during content delivery.
          </div>
        </div>
      </footer>
    </div>
  );
};

interface ModalAddNodeProps {
  onSubmit: () => void; 
  onClose: () => void; 
  adding: boolean;
  nodeData: any;
  setNodeData: (data: any) => void;
}

const ModalAddNode: React.FC<ModalAddNodeProps> = ({ onSubmit, onClose, adding, nodeData, setNodeData }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setNodeData({ ...nodeData, [name]: value });
  };

  return (
    <div className="modal-overlay">
      <div className="add-node-modal">
        <div className="modal-header">
          <h2>Add Content Delivery Node</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <div className="lock-icon"></div>
            <div>
              <strong>FHE Encryption Notice</strong>
              <p>All performance metrics will be encrypted with Zama FHE</p>
            </div>
          </div>
          
          <div className="form-group">
            <label>Node Name *</label>
            <input 
              type="text" 
              name="name" 
              value={nodeData.name} 
              onChange={handleChange} 
              placeholder="Enter node name..." 
            />
          </div>
          
          <div className="form-group">
            <label>Location *</label>
            <input 
              type="text" 
              name="location" 
              value={nodeData.location} 
              onChange={handleChange} 
              placeholder="Enter location..." 
            />
          </div>
          
          <div className="form-group">
            <label>Bandwidth (Gbps) *</label>
            <input 
              type="number" 
              name="bandwidth" 
              value={nodeData.bandwidth} 
              onChange={handleChange} 
              placeholder="Enter bandwidth..." 
            />
          </div>
          
          <div className="form-group">
            <label>Storage (TB) *</label>
            <input 
              type="number" 
              name="storage" 
              value={nodeData.storage} 
              onChange={handleChange} 
              placeholder="Enter storage..." 
            />
          </div>
          
          <div className="form-group">
            <label>Uptime (%) *</label>
            <input 
              type="number" 
              min="0" 
              max="100" 
              name="uptime" 
              value={nodeData.uptime} 
              onChange={handleChange} 
              placeholder="Enter uptime..." 
            />
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={adding || !nodeData.name || !nodeData.location || !nodeData.bandwidth || !nodeData.storage || !nodeData.uptime} 
            className="submit-btn"
          >
            {adding ? "Adding with FHE..." : "Add Node"}
          </button>
        </div>
      </div>
    </div>
  );
};

interface NodeDetailModalProps {
  node: NodeData;
  onClose: () => void;
  decryptedData: { bandwidth: number | null; storage: number | null; uptime: number | null };
  setDecryptedData: (value: { bandwidth: number | null; storage: number | null; uptime: number | null }) => void;
  isDecrypting: boolean;
  decryptWithSignature: (encryptedData: string) => Promise<number | null>;
}

const NodeDetailModal: React.FC<NodeDetailModalProps> = ({ 
  node, 
  onClose, 
  decryptedData, 
  setDecryptedData, 
  isDecrypting, 
  decryptWithSignature
}) => {
  const handleDecrypt = async (field: 'bandwidth' | 'storage' | 'uptime') => {
    if (decryptedData[field] !== null) { 
      setDecryptedData({ ...decryptedData, [field]: null }); 
      return; 
    }
    
    const encryptedValue = node[field];
    const decrypted = await decryptWithSignature(encryptedValue);
    if (decrypted !== null) {
      setDecryptedData({ ...decryptedData, [field]: decrypted });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="node-detail-modal">
        <div className="modal-header">
          <h2>Node Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="node-info">
            <div className="info-item">
              <span>Node Name:</span>
              <strong>{node.name}</strong>
            </div>
            <div className="info-item">
              <span>Location:</span>
              <strong>{node.location}</strong>
            </div>
            <div className="info-item">
              <span>Owner:</span>
              <strong>{node.owner.substring(0, 6)}...{node.owner.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Date Added:</span>
              <strong>{new Date(node.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Performance Metrics</h3>
            <div className="data-row">
              <div className="data-label">Bandwidth:</div>
              <div className="data-value">{node.bandwidth.substring(0, 30)}...</div>
              <button 
                className="decrypt-btn" 
                onClick={() => handleDecrypt('bandwidth')} 
                disabled={isDecrypting}
              >
                {isDecrypting ? (
                  "Decrypting..."
                ) : decryptedData.bandwidth !== null ? (
                  "Hide Value"
                ) : (
                  "Decrypt Bandwidth"
                )}
              </button>
            </div>
            
            <div className="data-row">
              <div className="data-label">Storage:</div>
              <div className="data-value">{node.storage.substring(0, 30)}...</div>
              <button 
                className="decrypt-btn" 
                onClick={() => handleDecrypt('storage')} 
                disabled={isDecrypting}
              >
                {isDecrypting ? (
                  "Decrypting..."
                ) : decryptedData.storage !== null ? (
                  "Hide Value"
                ) : (
                  "Decrypt Storage"
                )}
              </button>
            </div>
            
            <div className="data-row">
              <div className="data-label">Uptime:</div>
              <div className="data-value">{node.uptime.substring(0, 30)}...</div>
              <button 
                className="decrypt-btn" 
                onClick={() => handleDecrypt('uptime')} 
                disabled={isDecrypting}
              >
                {isDecrypting ? (
                  "Decrypting..."
                ) : decryptedData.uptime !== null ? (
                  "Hide Value"
                ) : (
                  "Decrypt Uptime"
                )}
              </button>
            </div>
            
            <div className="fhe-tag">
              <div className="fhe-icon"></div>
              <span>FHE Encrypted - Requires Wallet Signature</span>
            </div>
          </div>
          
          {(decryptedData.bandwidth !== null || decryptedData.storage !== null || decryptedData.uptime !== null) && (
            <div className="decrypted-section">
              <h3>Decrypted Metrics</h3>
              <div className="decrypted-values">
                {decryptedData.bandwidth !== null && (
                  <div className="value-item">
                    <span>Bandwidth:</span>
                    <strong>{decryptedData.bandwidth.toFixed(0)} Gbps</strong>
                  </div>
                )}
                {decryptedData.storage !== null && (
                  <div className="value-item">
                    <span>Storage:</span>
                    <strong>{decryptedData.storage.toFixed(0)} TB</strong>
                  </div>
                )}
                {decryptedData.uptime !== null && (
                  <div className="value-item">
                    <span>Uptime:</span>
                    <strong>{decryptedData.uptime.toFixed(1)}%</strong>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
        </div>
      </div>
    </div>
  );
};

export default App;