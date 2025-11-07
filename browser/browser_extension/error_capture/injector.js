// This script runs in the ISOLATED world, where the chrome.runtime API is available
// Its job is to receive messages from the background script and forward them to the MAIN world

// Listen for messages from the background script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Handle all the network-related messages (success and error)
  if ((message.action === 'logNetworkError' || message.action === 'logNetworkSuccess') && message.data) {
    // Use postMessage to pass the data to the MAIN world
    window.postMessage({
      type: message.action === 'logNetworkSuccess' ? 'MATRIX_API_SUCCESS_LOG' : 'MATRIX_ERROR_LOG',
      data: message.data
    }, '*');
  }
  // Send a response indicating the message has been handled
  sendResponse({ received: true });
  return true;
}); 