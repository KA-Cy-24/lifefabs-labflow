/* Presentation helpers only. The existing controls and generated Python remain
   authoritative. No parser, composer or hardware-state functions are replaced. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const node = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const button = (cls, text) => {
    const e = node('button', cls, text); e.type = 'button'; return e;
  };
  const visible = e => !!e && e.getClientRects().length > 0 && !e.closest('[hidden],.hidden');
  const inspectMode = () => $('modeInspect')?.classList.contains('active') || $('modeInspect')?.getAttribute('aria-selected') === 'true';
  const enabled = e => !!e && !e.disabled && !e.matches('[aria-disabled="true"]');
  let editorRefresh = () => {};
  function highlightEditor() {
    const editor = $('codeEditor'), tokenizer = window.LabFlowPythonTokens;
    if (!(editor instanceof HTMLTextAreaElement) || !tokenizer?.runMode || editor.closest('.lf-code-shell')) return;
    const shell = node('div', 'lf-code-shell');
    const paint = node('div', 'lf-code-paint'); paint.setAttribute('aria-hidden', 'true');
    const pre = node('pre'); paint.append(pre);
    editor.before(shell); shell.append(paint, editor);
    let last = null;
    const control = /^(?:if|elif|else|for|while|return|yield|break|continue|try|except|finally|raise|with|import|from|as|pass)$/;
    function syncScroll() { pre.style.transform = `translate(${-editor.scrollLeft}px, ${-editor.scrollTop}px)`; }
    function measure() {
      if (!visible(editor)) return;
      const s = getComputedStyle(editor);
      Object.assign(paint.style, {left: `${editor.offsetLeft + editor.clientLeft}px`, top: `${editor.offsetTop + editor.clientTop}px`, width: `${editor.clientWidth}px`, height: `${editor.clientHeight}px`});
      for (const k of ['fontFamily','fontSize','fontWeight','fontStyle','lineHeight','letterSpacing','tabSize','paddingTop','paddingRight','paddingBottom','paddingLeft']) pre.style[k] = s[k];
      // Textareas and the paint layer use the same no-wrap and tab settings.
      syncScroll();
    }
    function refresh() {
      if (!visible(editor)) return;
      if (editor.value !== last) {
        last = editor.value;
        // Bound time and DOM use. Large uploads still have an ordinary editor.
        if (last.length > 200000) { shell.classList.remove('lf-highlight-ready'); return; }
        try {
          const frag = document.createDocumentFragment();
          tokenizer.runMode(last, {name:'python',version:3}, (text, style) => {
            if (!style || !text.trim()) {frag.append(document.createTextNode(text)); return;}
            const token = node('span', style.split(/\s+/).filter(Boolean).map(s=>'cm-'+s).join(' '), text);
            if (style === 'keyword' && control.test(text)) token.classList.add('lf-control');
            frag.append(token);
          });
          // A final newline needs an extra zero-width glyph for identical line height.
          if (last.endsWith('\n')) frag.append(document.createTextNode('\u200b'));
          pre.replaceChildren(frag);
          shell.classList.add('lf-highlight-ready');
        } catch (e) { shell.classList.remove('lf-highlight-ready'); console.warn('LabFlow syntax highlighting unavailable', e); }
      }
      measure();
    }
    editor.addEventListener('input', refresh); editor.addEventListener('scroll', syncScroll, {passive:true});
    if (window.ResizeObserver) new ResizeObserver(measure).observe(editor);
    editorRefresh = refresh; refresh();
  }
  // Icons are deliberately schematic, not measurements or inferred well geometry.
  function icon(label) {
    const s = String(label).toLowerCase();
    let shape;
    if (/tip.?rack|\btips?\b/.test(s)) {
      shape = Array.from({length:6}, (_, i) => `<path d="M${10+i*8} 12h5l-2.5 18z"/>`).join('');
    } else if (/reservoir|trough/.test(s)) {
      shape = /\b1\b|single|1_reservoir/.test(s) ? '<rect x="9" y="10" width="46" height="23" rx="4"/>' : Array.from({length:5}, (_,i)=>`<rect x="9" y="${9+i*5}" width="46" height="3" rx="1"/>`).join('');
    } else if (/tube.?rack|tube|vial/.test(s)) {
      shape = Array.from({length:8},(_,i)=>`<circle cx="${14+(i%4)*12}" cy="${14+Math.floor(i/4)*15}" r="5"/>`).join('');
    } else if (/plate|well/.test(s)) {
      shape = Array.from({length:24},(_,i)=>`<circle cx="${11+(i%6)*8.5}" cy="${10+Math.floor(i/6)*8}" r="2.6"/>`).join('');
    } else { shape = '<path d="M14 30V13l12-5h23v22zM14 13l12 5h23M26 18v12"/>'; }
    const img = document.createElementNS('http://www.w3.org/2000/svg','svg');
    img.setAttribute('viewBox','0 0 64 42'); img.setAttribute('aria-hidden','true'); img.setAttribute('focusable','false');
    // Only fixed author-controlled artwork is inserted; option labels are never HTML.
    img.innerHTML = `<g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><rect x="4" y="4" width="56" height="34" rx="5"/>${shape}</g>`;
    return img;
  }
  let placementRefresh = () => {};
  function visualPlacement() {
    const type = $('hwLabwareType'), role = $('hwLabwareRole'), slot = $('hwLabwareSlot'), add = $('hwAddLabware');
    if (!(type instanceof HTMLSelectElement) || !(slot instanceof HTMLSelectElement) || !add || $('lfPlacementAssist')) return;
    const row = type.closest('.hardware-add-row') || type.closest('label'); if (!row) return;
    const pane = node('div','lf-place-visual'); pane.id = 'lfPlacementAssist';
    const left = node('div'), right = node('div'); pane.append(left,right);
    left.append(node('h4','','Choose labware visually'),node('p','','Select an item, then choose its purpose using the controls below. Icons are schematic.'));
    const choices = node('div','lf-labware-choices'); choices.setAttribute('role','group'); choices.setAttribute('aria-label','Labware choices'); left.append(choices);
    right.append(node('h4','','Choose a deck slot'),node('p','','Click a slot to select it, then use Place labware. Or drag an item onto a slot to place it.'));
    const grid = node('div','lf-placement-grid'); grid.setAttribute('role','group'); grid.setAttribute('aria-label','OT-2 placement slots'); right.append(grid);
    const summary = node('p','lf-placement-summary'); summary.setAttribute('aria-live','polite'); right.append(summary,node('p','','Use the original slot menu for module-mounted labware. The existing placement checker verifies availability.'));
    row.before(pane);
    let signature = '', dragging = null;
    const optionList = e => Array.from(e.options).filter(o => o.value !== '' && !o.hidden);
    const disabled = () => inspectMode() || !enabled(type) || !enabled(slot) || !enabled(add);
    function select(e, value) {
      const option = Array.from(e.options).find(o=>o.value===value && !o.disabled);
      if (!enabled(e) || !option || inspectMode()) return false;
      if (e.value !== value) {e.value=value; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true}));}
      return e.value === value;
    }
    // Only choose unambiguous bare numbered slots. Stacked/module locations stay in the native menu.
    function slotNumber(o) {
      const v=o.value.trim(), label=o.textContent.trim();
      if (/module|adapter|stack| on |mount/i.test(label)) return null;
      const match = v.match(/^(?:slot[: _-]?)?(1[01]|[1-9])$/i) || label.match(/^(?:deck\s+)?slot\s+(1[01]|[1-9])(?:\s*[-–—(:].*)?$/i);
      return match ? +match[1] : null;
    }
    function refresh(force=false) {
      if (!visible(pane)) return;
      const opts = optionList(type), slots=optionList(slot);
      const key = JSON.stringify([opts.map(o=>[o.value,o.text,o.disabled]),slots.map(o=>[o.value,o.text,o.disabled]),type.value,slot.value,role?.value,disabled()]);
      if (!force && signature===key) return; signature=key;
      const active = document.activeElement?.dataset.lfChoice;
      const activeSlot = document.activeElement?.dataset.lfSlot;
      choices.replaceChildren(); grid.replaceChildren();
      for (const o of opts) {
        const b=button('lf-labware-choice'); b.dataset.lfChoice=o.value;
        b.append(icon(o.text+' '+o.value),node('span','',o.text)); b.title=o.text;
        b.setAttribute('aria-pressed',String(o.value===type.value)); b.disabled=disabled()||o.disabled;
        b.draggable=!b.disabled; b.addEventListener('click',()=>{select(type,o.value); refresh();});
        b.addEventListener('dragstart',e=>{if(b.disabled){e.preventDefault();return;} dragging=o.value; e.dataTransfer?.setData('application/x-labflow-labware',o.value); if(e.dataTransfer)e.dataTransfer.effectAllowed='copy';});
        b.addEventListener('dragend',()=>{dragging=null; grid.querySelectorAll('.lf-drop-target').forEach(x=>x.classList.remove('lf-drop-target'));}); choices.append(b);
      }
      if (!opts.length) choices.append(node('p','','No labware options loaded yet.'));
      for (const n of [10,11,0,7,8,9,4,5,6,1,2,3]) {
        if (!n) {grid.append(node('span','lf-slot-trash','Fixed trash'));continue;}
        const matches=slots.filter(o=>slotNumber(o)===n && !o.disabled); const o=matches.length===1?matches[0]:null;
        const b=button('lf-slot-choice'); b.dataset.lfSlot=String(n); b.append(node('span','lf-slot-label',String(n))); b.setAttribute('aria-label','Deck slot '+n);
        b.setAttribute('aria-pressed',String(!!o&&slot.value===o.value)); b.disabled=disabled()||!o; b.title=o?o.text:'Not offered as an unambiguous bare slot; use the slot menu.';
        b.addEventListener('click',()=>{if(o)select(slot,o.value);refresh();});
        b.addEventListener('dragover',e=>{if(dragging!==null&&!b.disabled){e.preventDefault();b.classList.add('lf-drop-target'); if(e.dataTransfer)e.dataTransfer.dropEffect='copy';}});
        b.addEventListener('dragleave',()=>b.classList.remove('lf-drop-target'));
        b.addEventListener('drop',e=>{b.classList.remove('lf-drop-target'); if(dragging===null||b.disabled||!o)return; e.preventDefault();const chosen=dragging; dragging=null; if(select(type,chosen)&&select(slot,o.value)&&!disabled()) add.click(); refresh();}); grid.append(b);
      }
      summary.textContent=(type.selectedOptions[0]?.text||'No labware selected')+' · '+(slot.selectedOptions[0]?.text||'No slot selected')+(inspectMode()?' · Inspection mode (read-only)':'');
      if (active) Array.from(choices.children).find(e=>e.dataset.lfChoice===active)?.focus({preventScroll:true});
      if (activeSlot) Array.from(grid.children).find(e=>e.dataset.lfSlot===activeSlot)?.focus({preventScroll:true});
    }
    for (const el of [type,role,slot]) el?.addEventListener('change',()=>refresh());
    placementRefresh=refresh; refresh();
  }
  // Link diagnostics to the right section or exact source line without changing
  // the message, interpreting a warning as approval, or modifying source text.
  let fixRefresh=()=>{};
  function navigation() {
    const checks=document.querySelector('.analysis-panel');
    if (!checks) return;
    const jump = (target, line) => {
      const e=$(target)||document.querySelector(target.startsWith('.')?target:'#'+target);
      if (!visible(e)) return;
      if (e instanceof HTMLTextAreaElement && line>0) {
        const lines=e.value.split('\n');
        if (line<=lines.length) {
          const start=lines.slice(0,line-1).reduce((n,s)=>n+s.length+1,0);
          e.focus({preventScroll:true}); e.setSelectionRange(start,start+lines[line-1].length);
          const h=parseFloat(getComputedStyle(e).lineHeight)||20; e.scrollTop=Math.max(0,(line-3)*h); editorRefresh();
        }
      } else {
        const f=e.matches('input,button,select,textarea,a,summary')?e:e.querySelector('input:not([type=hidden]):not(:disabled),select:not(:disabled),button:not(:disabled),textarea:not(:disabled),summary');
        if (visible(f)) f.focus({preventScroll:true});
      }
      e.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
      e.classList.add('lf-fix-target'); setTimeout(()=>e.classList.remove('lf-fix-target'),2200);
    };
    function link(label,target,line) {
      const b=button('',label+' ↗'); b.addEventListener('click',()=>jump(target,line));return b;
    }
    const nav=node('div','lf-check-nav'); nav.append(node('strong','','Where to fix an issue'));
    const shortcuts=node('div','lf-fix-links'); shortcuts.append(link('Hardware setup','instrumentGalleryPanel'),link('Deck map','.sim-panel'),link('Block parameters','flowInspector'),link('Python source','codeEditor')); nav.append(shortcuts);
    const header=checks.querySelector('.panel-header'); if(header)header.after(nav); else checks.prepend(nav);
    const roots=()=>['instrumentGalleryPanel','visualFlowPanel','lfStudio','lfLibrary','lfRecovery'].map($).filter(Boolean).concat(checks,document.querySelector('.sim-panel')).filter(Boolean);
    const state=new WeakMap();
    const selectors='[role="alert"], [aria-invalid="true"], [class*="warn" i], [class*="error" i], [class*="danger" i], [class*="issue" i], [class*="invalid" i], [class*="diagnostic" i], [class*="check" i], [id*="status" i], [id*="message" i], [id*="error" i], [id*="warning" i]';
    function content(e) {
      return Array.from(e.childNodes).filter(x=>!(x instanceof Element&&x.classList.contains('lf-fix-links'))).map(x=>x.textContent).join(' ').trim();
    }
    function isDiagnostic(e) {
      if (!visible(e)|| e.closest('.lf-check-nav,.lf-fix-links,.lf-section-guide,button,label,select,textarea,input,svg,script,style') || e.matches('input,select,textarea,button,section,details')) return false;
      const t=content(e), cls=typeof e.className==='string'?e.className:'';
      if (!t || t.length>650) return false;
      return /(?:^|[-_\s])(?:error|warn(?:ing)?|danger|invalid|issue)(?:$|[-_\s])/i.test(cls) || e.getAttribute('role')==='alert' || /^(?:⚠|✕|✖|×|error\b|warning\b|not eligible\b|line\s+\d+\b|block\s+\d+\b)/i.test(t) || /\b(?:unresolved|not supported|cannot|missing|invalid|occupied|conflict|incompatible|failed|out of range|no pipette|not eligible|not rendered)\b/i.test(t) && /status|message|check|diagnostic|error|warn/i.test(e.id+' '+cls);
    }
    function routes(t,e) {
      const r=[], add=(l,id,line)=>{if(!r.some(x=>x[1]===id&&x[2]===line))r.push([l,id,line]);};
      const line=t.match(/\bline\s+(\d+)\b/i); if(line)add('Python line '+line[1],'codeEditor',+line[1]);
      if (e.closest('#lfRecovery')) add('Recovery settings','lfRecovery');
      if (e.closest('#lfStudio')) add('Device definition','lfStudio');
      else if(e.closest('#lfLibrary')) add('Library inputs','lfQuery');
      else {
        if (/tip.?rack|labware|plate|reservoir|slot|deck occupancy|module|pipette|mount|hardware/i.test(t)) add('Hardware setup','instrumentGalleryPanel');
        if (/well|aspirat|dispens|volume|tip|flow rate|block|action|mix|transfer|height|offset/i.test(t)) add('Block parameters','flowInspector');
        if (/coordinate|position|offset|deck map/i.test(t)) add('Deck map','.sim-panel');
        if (!r.length) {
          if(e.closest('#instrumentGalleryPanel'))add('Placement controls','hwLabwareType');
          else if(e.closest('#visualFlowPanel'))add('Block parameters','flowInspector');
          else if(e.closest('.sim-panel'))add('Hardware setup','instrumentGalleryPanel');
          else add('Python source','codeEditor');
        }
      }
      return r;
    }
    function scan(){
      for (const root of roots()) {
        const candidates=Array.from(root.querySelectorAll(selectors)).filter(isDiagnostic);
        // Prefer individual diagnostic rows over aggregate containers.
        for (const e of candidates.filter(x=>!candidates.some(y=>y!==x&&x.contains(y)))) {
          const t=content(e); if(state.get(e)===t&&e.querySelector(':scope > .lf-fix-links'))continue;
          e.querySelector(':scope > .lf-fix-links')?.remove();
          const row=node('span','lf-fix-links'); for(const args of routes(t,e))row.append(link(...args)); e.append(row);state.set(e,t);
        }
        for(const row of root.querySelectorAll('.lf-fix-links')) {
          if(row.closest('.lf-check-nav'))continue;
          if(!isDiagnostic(row.parentElement))row.remove();
        }
      }
    }
    fixRefresh=scan; scan();
  }
  function boot() {
    if(!document.body.classList.contains('lf-designer-page'))return;
    highlightEditor(); visualPlacement(); navigation();
    // Existing scripts set textarea.value and rebuild select options directly;
    // polling only changed snapshots observes those updates without monkeypatching.
    setInterval(()=>{if(!document.hidden){editorRefresh();placementRefresh();fixRefresh();}},300);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
