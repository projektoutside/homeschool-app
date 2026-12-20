// A lightweight portrait for the shop. Only the live desk decodes the animated poses.
async function image(path) {
  const texture = new Image();
  texture.src = new URL(path,import.meta.url).href;
  await texture.decode();
  return texture;
}

export function poseSheet(name, clip, scale=1, yOffset=0) {
  let poster, frames, loading;
  async function load(live) {
    if (!poster) poster = await image('./assets/'+name+'.webp').catch(()=>null);
    if (!live || frames) return;
    const path = './assets/'+name+'-'+clip;
    loading ??= Promise.all([
      image(path+'.webp'),
      fetch(new URL(path+'.json',import.meta.url)).then(r=>r.json()),
    ]).then(([sheet,data])=>{
      if (data.side*data.pixels === sheet.width && sheet.width === sheet.height &&
          (data.beaks || data.anchors)?.length + (data.idle || 0) === data.side**2)
        frames = {sheet,...data};
    }).catch(()=>{}).finally(()=>{loading=null;});
    await loading;
  }

  function draw(c,pose) {
    const size=320*scale, x=150-size/2, y=142-size/2+yOffset;
    const i=pose.frame;
    if (frames && i!=null) {
      const {sheet,side,pixels,beaks,idle,anchors} = frames;
      c.drawImage(sheet, (i%side)*pixels, Math.floor(i/side)*pixels, pixels,pixels,x,y,size,size);
      const anchor = beaks ? beaks[i] : anchors[i-idle];
      if (anchor) return [[x+size*anchor[0]/pixels,y+size*anchor[1]/pixels]];
    } else if (poster) c.drawImage(poster,x,y,size,size);
    else {
      c.font='bold 49px sans-serif';
      c.textAlign='center';
      c.fillStyle='#fff4ae';
      c.fillText(name[0].toUpperCase()+name.slice(1),150,158);
    }
    return [[150,142]];
  }
  return {load,draw,get frames(){return frames;}};
}
