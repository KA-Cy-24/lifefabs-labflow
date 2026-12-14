/* Rendering and interaction only. All RFU and band-opacity calculations come from Python. */
(() => {
  'use strict';
  const $ = id => document.getElementById('det-' + id);
  const status = text => $('status').textContent = text;
  const modelId = 'simulations.models.detectr_models:detectr_model';
  const worker = new Worker('js/detectr-worker.js');
  const pending = new Map();
  let requestId = 0, revision = 0, ready = false, defaults, parameters, course = null, snapshot, animation = 0, parameterSource = 'Illustrative defaults';
  worker.onmessage = ({data}) => { const callback = pending.get(data.id); if (!callback) return; pending.delete(data.id); data.error ? callback.reject(Error(data.error)) : callback.resolve(data.result); };
  worker.onerror = () => { for (const callback of pending.values()) callback.reject(Error('Python worker failed')); pending.clear(); ready = false; $('run').disabled = true; status('Python engine unavailable. Check your network connection and reload.'); };
  function request(kind, payload) { return new Promise((resolve, reject) => { const id = ++requestId; pending.set(id, {resolve, reject}); worker.postMessage({id, kind, payload}); }); }
  const exportButtons = ['png', 'csv', 'copy'];
  function theme() { const s = getComputedStyle(document.documentElement); return {ink: s.getPropertyValue('--ink').trim(), muted: s.getPropertyValue('--muted').trim(), line: s.getPropertyValue('--line').trim(), bg: s.getPropertyValue('--card').trim()}; }
  function invalidate() {
    revision++; cancelAnimationFrame(animation); course = null; snapshot = null;
    $('time').value = 0; $('time').disabled = true; $('reset').disabled = true;
    exportButtons.forEach(x => $(x).disabled = true); $('run').disabled = !ready;
    $('on-value').textContent = $('on').value; $('off-value').textContent = $('off').value;
    $('feedback').textContent = 'Run the virtual assay to compare readouts.';
    if (ready) status('Ready to run'); render();
  }
  function drawStrip(canvas, time, opacity) {
    const c = canvas.getContext('2d'); c.clearRect(0,0,240,370);
    c.fillStyle='#d9dde5'; c.beginPath(); c.roundRect(50,8,140,350,16); c.fill();
    c.fillStyle='#ffffff'; c.fillRect(76,31,88,250); c.fillStyle='#fbf4f5'; c.fillRect(86,40,68,232);
    const front = Math.min(1,time/3); c.fillStyle='rgba(206,55,115,.10)'; c.fillRect(86,272-232*front,68,232*front);
    c.fillStyle='#a91e5d'; c.globalAlpha=Math.min(1,Math.max(0,(front-.7)/.3)); c.fillRect(86,84,68,8);
    c.globalAlpha=opacity*(front>=.5?1:0); c.fillRect(86,151,68,8); c.globalAlpha=1;
    c.fillStyle='#5d6675'; c.font='bold 16px Arial'; c.fillText('C',166,92); c.fillText('T',166,159);
    c.fillStyle='#f9fafb'; c.beginPath(); c.ellipse(120,315,30,20,0,0,Math.PI*2); c.fill();
    if(time>0){c.fillStyle='#e3b4c9'; c.beginPath();c.ellipse(120,317,23,13,0,0,Math.PI*2);c.fill();}
    c.fillStyle='#505b6a'; c.font='12px Arial'; c.textAlign='center';c.fillText('SAMPLE',120,349);c.textAlign='left';
  }
  function drawChart(canvas, time, colors = theme()) {
    const c=canvas.getContext('2d'), w=canvas.width,h=canvas.height;
    c.clearRect(0,0,w,h); c.fillStyle=colors.bg;c.fillRect(0,0,w,h);
    const l=78,r=w-24,t=18,b=h-64, peak=Math.max(1000,...(course||[]).map(p=>Math.max(p.target_rfu,p.control_rfu))), max=Math.ceil(peak/500)*500;
    const x=v=>l+v/60*(r-l), y=v=>b-v/max*(b-t);
    c.font='15px Arial';c.strokeStyle=colors.line;c.fillStyle=colors.muted;
    for(let i=0;i<=4;i++){const v=max*i/4;c.beginPath();c.moveTo(l,y(v));c.lineTo(r,y(v));c.stroke();c.textAlign='right';c.fillText(Math.round(v),l-8,y(v)+5);}
    c.textAlign='center';for(let i=0;i<=60;i+=15)c.fillText(i,x(i),b+22);
    c.fillText('Time (min)',(l+r)/2,h-9);c.save();c.translate(17,(b+t)/2);c.rotate(-Math.PI/2);c.fillText('Fluorescence (RFU)',0,0);c.restore();
    c.strokeStyle='#d49c48';c.setLineDash([7,5]);c.beginPath();c.moveTo(l,y(400));c.lineTo(r,y(400));c.stroke();c.setLineDash([]);
    if(!course)return;
    for(const [field,color] of [['target_rfu','#548ce5'],['control_rfu','#c35391']]){
      c.beginPath();c.strokeStyle=color;c.lineWidth=3;course.forEach((p,i)=>i?c.lineTo(x(p.time_minutes),y(p[field])):c.moveTo(x(p.time_minutes),y(p[field])));c.stroke();
      const p=course[Math.round(time*2)];c.fillStyle=color;c.beginPath();c.arc(x(time),y(p[field]),5,0,Math.PI*2);c.fill();
    }
    c.lineWidth=1;c.strokeStyle=colors.muted;c.setLineDash([4,5]);c.beginPath();c.moveTo(x(time),t);c.lineTo(x(time),b);c.stroke();c.setLineDash([]);
  }
  function render() {
    const time=Number($('time').value), p=course?.[Math.round(time*2)];
    $('time-value').textContent=time+' min';drawStrip($('control-strip'),p?time:0,p?.control_opacity||0);drawStrip($('target-strip'),p?time:0,p?.target_opacity||0);drawChart($('chart'),time);
    for(const label of ['control','target']){
      $(label+'-rfu').textContent=p?Math.round(p[label+'_rfu'])+' RFU':'— RFU';
      $(label+'-result').textContent=!p?'Not run':time<3?'Developing':label==='control'?(p.control_positive?'False positive (model)':'Negative (model)'):(p.target_positive?'Signal above threshold':'Signal below threshold');
    }
    if(p)$('feedback').textContent=time<3?'The virtual strips are still developing.':p.control_positive?'The model control exceeds the teaching threshold; the simulated target result is not interpretable.':p.target_positive?'The sample exceeds the teaching threshold while the control remains below it.':'The sample signal remains below the teaching threshold.';
  }
  async function run(){
    if(!ready)return;invalidate();const ticket=revision; $('run').disabled=true;status('Calculating time course…');
    const inputs={on_target_score:Number($('on').value),off_target_score:Number($('off').value),seed_mismatches:Number($('mismatch').value)};
    const scenario=$('scenario').value==='custom'?($('custom').value.trim()||'Custom scenario'):$('scenario').selectedOptions[0]?.textContent||'Learning scenario';
    try {const result=await request('simulate',{inputs,parameters});if(ticket!==revision)return;course=result;snapshot={inputs,parameters:{...parameters},scenario,parameterSource};const start=performance.now();status('Virtual assay developing…');
      function frame(now){if(ticket!==revision)return;const fraction=Math.min(1,(now-start)/3500);$('time').value=Math.round(fraction*60)/2;render();if(fraction<1)animation=requestAnimationFrame(frame);else{$('time').disabled=false;$('reset').disabled=false;$('run').disabled=false;exportButtons.forEach(x=>$(x).disabled=false);status('Complete — explore the time course');}}
      animation=requestAnimationFrame(frame);
    }catch(error){if(ticket===revision){status('Model error: '+error.message);$('run').disabled=false;}}
  }
  function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function summary(){const time=Number($('time').value),p=course[Math.round(time*2)];return `Lifefabs LabFlow — DETECTR educational simulation\nScenario: ${snapshot.scenario}\nParameters: ${snapshot.parameterSource}\nInputs: ${JSON.stringify(snapshot.inputs)}\nModel coefficients: ${JSON.stringify(snapshot.parameters)}\nTime: ${time} min\nTarget: ${p.target_rfu.toFixed(2)} RFU\nControl: ${p.control_rfu.toFixed(2)} RFU\n${$('feedback').textContent}\nIllustrative model; not diagnostic validation.`;}
  $('run').onclick=run;$('reset').onclick=()=>{$('time').value=0;render();};$('time').oninput=render;
  for(const name of ['on','off','mismatch','custom'])$(name).addEventListener('input',invalidate);
  $('copy').onclick=async()=>{if(!course)return;try{await navigator.clipboard.writeText(summary());status('Summary copied');}catch(error){status('Clipboard unavailable; download the result card or CSV instead.');}};
  $('csv').onclick=()=>{if(!course)return;const keys=['time_minutes','target_rfu','control_rfu','target_opacity','control_opacity'];download(new Blob([keys.join(',')+'\n'+course.map(p=>keys.map(k=>p[k]).join(',')).join('\n')+'\n'],{type:'text/csv'}),'detectr-time-course.csv');};
  $('png').onclick=()=>{if(!course)return;const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=980;const c=canvas.getContext('2d');c.fillStyle='#ffffff';c.fillRect(0,0,1200,980);c.fillStyle='#16213a';c.font='bold 29px Arial';c.fillText('Lifefabs LabFlow | DETECTR simulation',35,47);c.font='17px Arial';c.fillText(snapshot.scenario.slice(0,85),35,80);c.fillText('Negative control',35,120);c.fillText('Target sample',240,120);c.drawImage($('control-strip'),35,133,180,278);c.drawImage($('target-strip'),240,133,180,278);const plot=document.createElement('canvas');plot.width=760;plot.height=440;drawChart(plot,Number($('time').value),{ink:'#16213a',muted:'#46536a',line:'#dce2ed',bg:'#fff'});c.drawImage(plot,440,105,720,417);c.font='18px Arial';c.fillText($('control-rfu').textContent,70,440);c.fillText($('target-rfu').textContent,265,440);c.fillText('Selected time: '+$('time-value').textContent,35,492);c.font='15px Arial';let y=552;for(const line of summary().split('\n')){const words=line.split(/\s+/);let current='';for(const word of words){if(c.measureText(current+' '+word).width>1100&&current){c.fillText(current,35,y);y+=22;current=word;}else current+=(current?' ':'')+word;}c.fillText(current,35,y);y+=24;}canvas.toBlob(blob=>{if(blob)download(blob,'detectr-result-card.png');},'image/png');};
  $('defaults').onclick=()=>{if(!ready)return;parameters={...defaults};parameterSource='Illustrative defaults';$('parameter-label').textContent=parameterSource;$('parameters').value='';invalidate();};
  $('parameters').onchange=async()=>{const file=$('parameters').files[0];if(!file||!ready)return;invalidate();const ticket=revision;$('run').disabled=true;try{if(file.size>1000000)throw Error('Parameter file too large');const data=JSON.parse(await file.text());if(data.model&&data.model!==modelId)throw Error('Parameter file belongs to another model');const validated=await request('validate',data.parameters||data);if(ticket!==revision)return;parameters=validated;parameterSource='Imported: '+file.name;$('parameter-label').textContent=parameterSource;invalidate();}catch(error){if(ticket===revision){$('run').disabled=false;status('Parameter file rejected: '+error.message);}}};
  async function loadScenarios(){try{const response=await fetch('data/detectr-scenarios.json');if(!response.ok)throw Error('Unavailable');const items=await response.json();for(const item of items)$('scenario').add(new Option(item.name,item.id));const change=()=>{$('context').textContent=items.find(x=>x.id===$('scenario').value)?.context||'';$('custom-wrap').hidden=$('scenario').value!=='custom';invalidate();};$('scenario').onchange=change;change();}catch(error){$('scenario').add(new Option('General classroom scenario','general'));$('context').textContent='Scenario list unavailable; use the general classroom model.';}}
  new MutationObserver(render).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  render();loadScenarios();request('init').then(result=>{defaults=result;parameters={...result};ready=true;invalidate();}).catch(error=>status('Python engine unavailable: '+error.message+' — check the Pyodide CDN connection.'));
})();
