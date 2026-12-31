// On the simulator the program starts a battle by itself and says how it's doing
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const load = document.getElementById('loading');
  const say = () => { const g = window.__game; console.log('TEST', JSON.stringify({ t: Math.round(performance.now() / 1000), state: g && g.state, quality: g && g.settings && g.settings.quality, touch: g && g.isTouch, view: innerWidth + 'x' + innerHeight + '@' + devicePixelRatio, pixels: g && g.renderer ? g.renderer.domElement.width + 'x' + g.renderer.domElement.height : '', calls: g && g.renderer ? g.renderer.info.render.calls : 0, sound: g && g.audio && g.audio.ctx ? g.audio.ctx.state : 'none' })); };
  setInterval(say, 10000);
  while (!load.classList.contains('done')) await wait(250);
  say();
  await wait(4000);
  __game.audio.unlock();
  __game.startMatch();
  await wait(6000);
  const b = document.getElementById('btn-deploy');
  if (b) b.click();
  await wait(8000);
  say();
})();
