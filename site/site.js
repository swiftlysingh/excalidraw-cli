for (const button of document.querySelectorAll('.copy')) {
  if (!navigator.clipboard) continue;
  button.hidden = false;
  button.addEventListener('click', async () => {
    const code = button.closest('.code-block').querySelector('code');
    try {
      await navigator.clipboard.writeText(code.textContent);
      button.textContent = 'Copied';
    } catch {
      button.textContent = 'Select and copy below';
    }
    setTimeout(() => {
      button.textContent = 'Copy';
    }, 2400);
  });
}
// Loading the GIF only while open lets visitors start and stop the recording.
for (const demo of document.querySelectorAll('.terminal-demo')) {
  demo.addEventListener('toggle', () => {
    const image = demo.querySelector('img');
    if (demo.open) image.src = image.dataset.demoSrc;
    else image.removeAttribute('src');
  });
}
