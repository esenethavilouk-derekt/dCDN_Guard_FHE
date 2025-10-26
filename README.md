# dCDN_Guard_FHE: A Fully Homomorphic Encrypted Decentralized Content Delivery Network

dCDN_Guard_FHE revolutionizes digital content distribution by harnessing the power of **Zama's Fully Homomorphic Encryption (FHE) technology**. Our decentralized content delivery network (dCDN) enables users to request content securely while maintaining their privacy, making it a pioneering solution in the realm of decentralized applications.

## The Challenge

In today's internet landscape, user privacy is often compromised during content delivery. Traditional content delivery networks (CDNs) gather and store user data, leading to potential misuse and invasion of privacy. Users are left vulnerable as their browsing history and personal data are tracked and recorded. Additionally, censorship and restricted access to content remain pervasive issues, leaving users searching for a reliable alternative.

## The FHE Solution

By implementing **Zama's open-source libraries**, such as **Concrete**, **TFHE-rs**, and the **zama-fhe SDK**, dCDN_Guard_FHE addresses these concerns head-on. Our innovative solution encrypts user request metadata, including the requested content URL and user IP address, using fully homomorphic encryption. This allows dCDN nodes to provide caching and acceleration services without ever knowing what content the user is requesting. The result? Enhanced user privacy, resistance to censorship, and a more secure browsing experience.

## Key Features

- **Encrypted Request Metadata:** User request metadata is FHE encrypted, ensuring that only the user has access to their data.
- **Secure Routing and Caching Decisions:** Content routing and caching decisions are made based on encrypted data, minimizing the risk of data exposure.
- **Censorship Resistance:** dCDN_Guard_FHE offers a robust solution for censorship-resistant content distribution.
- **User Privacy Protection:** Users can access content without worry, as their browsing history remains confidential and unrecorded by CDN nodes.
- **Performance Measurement Dashboard:** Monitor network performance through an intuitive dashboard integrated with API management features.

## Technology Stack

- **Zama's SDK** for Fully Homomorphic Encryption
- **Node.js** for server-side operations
- **Hardhat** or **Foundry** for smart contract development and deployment
- **IPFS** for decentralized file storage
- **Express.js** for building the backend APIs

## Directory Structure

```plaintext
dCDN_Guard_FHE/
├── contracts/
│   └── dCDN_Guard_FHE.sol
├── src/
│   ├── index.js
│   └── api/
├── tests/
│   ├── test.js
│   └── ...
├── dashboard/
│   ├── performance.js
│   └── ...
├── package.json
└── README.md
```

## Installation Guide

Before diving into the code, ensure you have the following dependencies installed:

- **Node.js**: Ensure you have version 14 or higher.
- **Hardhat** or **Foundry**: Choose your preferred framework for building and testing smart contracts.

To set up the project:

1. Extract the project files into a desired directory.
2. Open your terminal and navigate to the project directory.
3. Run the following command to install the necessary dependencies, including the Zama FHE libraries:

   ```bash
   npm install
   ```

Please **do not** use `git clone` or any URLs for this process.

## Build & Run Guide

Once your environment is ready, you can compile, test, and run the project using the following commands:

1. **Compile the smart contracts:**

   ```bash
   npx hardhat compile
   ```

2. **Run tests to ensure everything works as expected:**

   ```bash
   npx hardhat test
   ```

3. **Start the application server:**

   ```bash
   node src/index.js
   ```

## Sample Code Snippet

Here’s a brief example of how you can utilize the FHE functionality in your project to securely handle user requests:

```javascript
const { encryptRequest } = require('zama-fhe-sdk');

async function requestContent(url, userIp) {
    // Encrypt the user request
    const encryptedRequest = encryptRequest(url, userIp);

    // Send encrypted request to dCDN node
    const response = await fetch('https://your-dcdn-node.com/fetch', {
        method: 'POST',
        body: JSON.stringify({ data: encryptedRequest }),
        headers: { 'Content-Type': 'application/json' },
    });

    const content = await response.json();
    return content;
}

// Example usage
requestContent('https://example.com/resource', '192.168.1.1')
    .then(content => {
        console.log('Content received:', content);
    })
    .catch(error => {
        console.error('Error in content request:', error);
    });
```

## Acknowledgements

### Powered by Zama

We extend our gratitude to the incredible Zama team for their groundbreaking contributions to FHE technology. Their dedication to open-source tools has made it possible for us to create this secure and efficient decentralized solution for content distribution. Together, we're shaping a future where privacy and security are paramount in digital interactions. 

Join us in this endeavor to build a more secure internet. Embrace the power of **dCDN_Guard_FHE** and experience content delivery without compromise!