// ============================================================
// WALLET GUARD — simplified and fixed
// ============================================================

async function checkWallet() {
  if (typeof window.ethereum === 'undefined') {
    window.location.href = '/connect.html';
    return null;
  }

  // If user manually disconnected, don't auto-reconnect
  const stored = localStorage.getItem('tori_wallet');
  if (!stored) {
    window.location.href = '/connect.html';
    return null;
  }

  try {
    const accounts = await window.ethereum.request({ method: 'eth_accounts' });

    if (accounts.length === 0) {
      localStorage.removeItem('tori_wallet');
      window.location.href = '/connect.html';
      return null;
    }

    localStorage.setItem('tori_wallet', accounts[0]);

    window.ethereum.on('accountsChanged', (accounts) => {
      if (accounts.length === 0) {
        localStorage.removeItem('tori_wallet');
        window.location.href = '/connect.html';
      } else {
        localStorage.setItem('tori_wallet', accounts[0]);
        window.location.reload();
      }
    });

    return accounts[0];

  } catch (e) {
    if (stored) return stored;
    window.location.href = '/connect.html';
    return null;
  }
}

async function ensureArbitrum() {
  const ARBITRUM_SEPOLIA_CHAIN_ID = '0x66eee';
  try {
    const chainId = await window.ethereum.request({ method: 'eth_chainId' });
    if (chainId !== ARBITRUM_SEPOLIA_CHAIN_ID) {
      try {
        await window.ethereum.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId: ARBITRUM_SEPOLIA_CHAIN_ID }],
        });
      } catch (switchError) {
        if (switchError.code === 4902) {
          await window.ethereum.request({
            method: 'wallet_addEthereumChain',
            params: [{
              chainId: ARBITRUM_SEPOLIA_CHAIN_ID,
              chainName: 'Arbitrum Sepolia',
              nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
              rpcUrls: ['https://sepolia-rollup.arbitrum.io/rpc'],
              blockExplorerUrls: ['https://sepolia.arbiscan.io/'],
            }],
          });
        }
      }
    }
    return true;
  } catch (e) {
    return false;
  }
}

async function payAndSend(wallet, onSuccess, onCancel) {
  const MESSAGE_FEE = '0x38D7EA4C68000'; // 0.001 ETH

  try {
    await ensureArbitrum();

    const gasPrice = await window.ethereum.request({ method: 'eth_gasPrice' });
    const gasPriceHex = '0x' + (BigInt(gasPrice) * 2n).toString(16);

    const txHash = await window.ethereum.request({
      method: 'eth_sendTransaction',
      params: [{
        from: wallet,
        to: '0x21CA979df5975243D227E1537DAA65A11dBaF321',
        value: MESSAGE_FEE,
        gasPrice: gasPriceHex,
      }],
    });

    console.log('Payment tx:', txHash);
    onSuccess(txHash);

} catch (e) {
    if (e.code === 4001) {
      onCancel('rejected');
    } else if (e.message && e.message.toLowerCase().includes('insufficient')) {
      onCancel('insufficient');
    } else {
      console.error('Payment error:', e);
      onCancel('error');
    }
  }
}

window.walletGuard = { checkWallet, ensureArbitrum, payAndSend };