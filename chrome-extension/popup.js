document.getElementById('btn-start').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url.includes('chatwork.com')) {
    alert('Chatwork (https://www.chatwork.com/) のタブを開いてから実行してください。');
    return;
  }

  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ['inject.js']
  });
  window.close();
});
