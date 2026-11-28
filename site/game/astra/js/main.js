import {Input} from './input.js';
import {Sound} from './audio.js';
import {Game} from './game.js';
import {Renderer} from './render.js';
import {UI} from './ui.js';
import {ModelStage} from './modelstage.js';

const sound=new Sound(),game=new Game(new Input(),sound),ui=new UI(game);game.ui=ui;
const renderer=new Renderer(document.getElementById('game'),game);
game.stage=new ModelStage(game);
ui.title();
let last=performance.now(),lastMode='',lastModelRevision=-1,accumulator=0;
function frame(now){
  const elapsed=Math.min((now-last)/1000,.1);last=now;accumulator+=elapsed;
  // Keep combat timing and collision steps consistent when rendering slows down.
  while(accumulator>=1/60){game.update(1/60);accumulator-=1/60;}
  // A paused scene still needs one repaint when an asynchronous model/image
  // arrives or the viewport changes. Simulation and animations stay frozen.
  if(game.mode==='playing'||game.mode!==lastMode||renderer.needsRender||game.stage.revision!==lastModelRevision){
    renderer.render(elapsed);lastModelRevision=game.stage.revision;
  }
  lastMode=game.mode;ui.update(elapsed);requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&game.mode==='playing')game.pause();});
window.addEventListener('blur',()=>{if(game.mode==='playing')game.pause();});
// Expose read-only inspection and explicit test helpers only on localhost.
if(['127.0.0.1','localhost'].includes(location.hostname))window.__ASTERISM__={game,renderer,ui};
