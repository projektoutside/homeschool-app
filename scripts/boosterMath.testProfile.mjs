// Keep single-player regression tests independent of the network and global board.
// The league suite runs real onboarding with its own isolated Worker and database.
import { season } from '../public/Games/BoosterMath/season.mjs';

export async function usePlayer(page) {
  await page.addInitScript(season => {
    if (!location.pathname.includes('/Games/BoosterMath/')) return;
    const key='booster-math:fresh-start-3:player-profile';
    const welcome='booster-math:season-'+season+':welcome';
    if (!localStorage.getItem(welcome)) localStorage.setItem(welcome,'start');
    const id='1'.repeat(32);
    if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify({
      first:0,last:0,tag:0,id,version:1,guest:crypto.randomUUID()+crypto.randomUUID(),
    }));
    const original=window.fetch.bind(window);
    window.fetch=(url,options)=>{
      if (['http://127.0.0.1:8796/','https://xio-booster-league.xatori.workers.dev/'].some(base=>String(url).startsWith(base)))
        return Promise.resolve(Response.json({id,version:1}));
      return original(url,options);
    };
  }, season);
}
