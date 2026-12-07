// a mock of the composition: move the cards and pools into the side column, items and features under the stage (DOM only, for a look)
await page.evaluate(() => {
  const side = document.querySelector('.sheet__side');
  const defend = side.querySelector('.defend');
  const bonus = document.querySelector('.bonus');
  const pools = document.querySelector('.pools');
  side.insertBefore(bonus, defend);
  defend.after(pools);
  const secs = [...document.querySelectorAll('.ref > .ref__sec')].slice(-2);
  const foot = document.createElement('aside');
  foot.className = 'ref ref--foot';
  for (const s of secs) foot.append(s);
  document.querySelector('.sheet__main').append(foot);
});
return 1;
