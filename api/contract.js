const { ethers } = require('ethers');

// ToriTreasury ABI — only the functions we need
const TREASURY_ABI = [
  "function sendMessage() external payable",
  "function releasePrize(address winner) external",
  "function startNewRound(string calldata newRoundName) external",
  "function getGameState() external view returns (uint256 round, string memory roundName, uint256 pool, uint256 attempts, uint256 fee, uint256 winnersCount)",
  "function getAllWinners() external view returns (tuple(address wallet, uint256 round, string roundName, uint256 prize, uint256 timestamp, uint256 attempts)[])",
  "function messageFee() external view returns (uint256)",
  "function prizePool() external view returns (uint256)",
  "function currentRound() external view returns (uint256)",
  "function currentRoundName() external view returns (string)",
  "event MessageSent(address indexed player, uint256 round, uint256 amount, uint256 totalPool, uint256 attemptNumber)",
  "event RoundWon(address indexed winner, uint256 round, string roundName, uint256 prize, uint256 totalAttempts)",
];

class ToriContract {
  constructor() {
    this.provider = null;
    this.signer = null;
    this.contract = null;
    this.initialized = false;
  }

  async init() {
    const rpcUrl = process.env.RPC_URL || 'https://sepolia-rollup.arbitrum.io/rpc';
    const privateKey = process.env.PRIVATE_KEY;
    const contractAddress = process.env.CONTRACT_ADDRESS;

    if (!privateKey) {
      console.warn('⚠️  PRIVATE_KEY not set — contract interaction disabled');
      return false;
    }

    if (!contractAddress) {
      console.warn('⚠️  CONTRACT_ADDRESS not set — contract interaction disabled');
      return false;
    }

    try {
      this.provider = new ethers.JsonRpcProvider(rpcUrl);
      this.signer = new ethers.Wallet(privateKey, this.provider);
      this.contract = new ethers.Contract(contractAddress, TREASURY_ABI, this.signer);

      // Verify connection
      const network = await this.provider.getNetwork();
      const balance = await this.provider.getBalance(this.signer.address);

      console.log(`✅ Contract connected on chain ${network.chainId}`);
      console.log(`   Contract: ${contractAddress}`);
      console.log(`   Backend wallet: ${this.signer.address}`);
      console.log(`   Backend balance: ${ethers.formatEther(balance)} ETH`);

      if (balance < ethers.parseEther('0.01')) {
        console.warn('⚠️  Backend wallet has low ETH — get more from faucet for gas fees');
      }

      this.initialized = true;
      return true;
    } catch (e) {
      console.error('❌ Contract init failed:', e.message);
      return false;
    }
  }

  // Get current game state from chain
  async getGameState() {
    if (!this.initialized) return null;
    try {
      const state = await this.contract.getGameState();
      return {
        round: Number(state[0]),
        roundName: state[1],
        pool: parseFloat(ethers.formatEther(state[2])),
        totalAttempts: Number(state[3]),
        messageFee: parseFloat(ethers.formatEther(state[4])),
        winnersCount: Number(state[5]),
      };
    } catch (e) {
      console.error('getGameState error:', e.message);
      return null;
    }
  }

  // Release prize to winner — called by backend after win validation
  async releasePrize(winnerAddress) {
    if (!this.initialized) {
      console.warn('Contract not initialized — skipping releasePrize');
      return null;
    }

    try {
      console.log(`💸 Releasing prize to ${winnerAddress}...`);

      const tx = await this.contract.releasePrize(winnerAddress, {
  gasLimit: 500000
});

      console.log(`   TX submitted: ${tx.hash}`);
      const receipt = await tx.wait();
      console.log(`   ✅ Prize released! Block: ${receipt.blockNumber}`);
      console.log(`   Arbiscan: https://sepolia.arbiscan.io/tx/${tx.hash}`);

      return {
        txHash: tx.hash,
        blockNumber: receipt.blockNumber,
        arbiscanUrl: `https://sepolia.arbiscan.io/tx/${tx.hash}`
      };
    } catch (e) {
      console.error('❌ releasePrize error:', e.message);
      throw e;
    }
  }

  // Start new round after winner is paid
  async startNewRound(roundName) {
    if (!this.initialized) return null;

    try {
      console.log(`🔄 Starting new round: "${roundName}"...`);
      const tx = await this.contract.startNewRound(roundName, {
        gasLimit: 300000
      });
      await tx.wait();
      console.log(`   ✅ New round started!`);
      return tx.hash;
    } catch (e) {
      console.error('startNewRound error:', e.message);
      throw e;
    }
  }

  // Get all past winners from chain
  async getAllWinners() {
    if (!this.initialized) return [];
    try {
      const winners = await this.contract.getAllWinners();
      return winners.map(w => ({
        wallet: w.wallet,
        round: Number(w.round),
        roundName: w.roundName,
        prize: parseFloat(ethers.formatEther(w.prize)),
        timestamp: new Date(Number(w.timestamp) * 1000).toISOString(),
        attempts: Number(w.attempts),
      }));
    } catch (e) {
      console.error('getAllWinners error:', e.message);
      return [];
    }
  }
}

module.exports = new ToriContract();
