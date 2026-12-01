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
// The GIF loads only after Play, and Stop unloads it, so visitors control the motion.
for (const screen of document.querySelectorAll('.terminal-screen')) {
  const button = screen.querySelector('.play');
  const image = screen.querySelector('img');
  const poster = screen.querySelector('.terminal-poster');
  button.hidden = false;
  button.addEventListener('click', () => {
    const playing = button.dataset.state === 'playing';
    if (playing) image.removeAttribute('src');
    else image.src = image.dataset.demoSrc;
    image.hidden = playing;
    poster.hidden = !playing;
    button.dataset.state = playing ? 'stopped' : 'playing';
    button.textContent = playing ? 'Play the recording' : 'Stop';
    button.focus();
  });
}
