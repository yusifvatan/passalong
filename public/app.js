'use strict';
const $ = id => document.getElementById(id);
const random = () => crypto.getRandomValues(new Uint32Array(1))[0];
const code = String(10000000 + random() % 90000000);
const prefix = 'passalong-direct-v2-';
const limit = 100 * 1024 * 1024;
let peer, link, ready=false, busy=false, selected=[], incoming, pending, timer;
const report = text => $('progress').textContent=text;
function setTheme(light){
  document.documentElement.dataset.theme=light?'light':'dark';
  $('theme').textContent=light?'☾  Dark mode':'☼  Light mode';
}
let light=false;
try{light=localStorage.getItem('theme')==='light'}catch{}
setTheme(light);
$('theme').onclick=()=>{
  light=!light;
  setTheme(light);
  try{localStorage.setItem('theme',light?'light':'dark')}catch{}
};
function update(){
  $('message').disabled=!ready || busy || !$('note').value;
  $('files').disabled=!ready || busy || !selected.length;
  $('files').hidden=!selected.length;
  $('file').disabled=busy;
  $('count').textContent=$('note').value.length+' / 3000';
}
function select(files){
  if(busy)return;
  selected=Array.from(files);
  if(selected.some(f=>f.size>limit)){
    selected=[];
    report('Choose files of 100 MiB or less each.');
  }
  $('choice').textContent=selected.length>1 ? selected.length+' files selected' : selected[0]?.name || 'Choose files or drop them here';
  update();
}
$('note').oninput=update;
$('file').onchange=e=>{select(e.target.files);e.target.value=''};
$('drop').ondragover=e=>e.preventDefault();
$('drop').ondrop=e=>{e.preventDefault();select(e.dataTransfer.files)};
$('clear').onclick=()=>{
  for(const a of $('items').querySelectorAll('a')) URL.revokeObjectURL(a.href);
  $('items').replaceChildren();
  $('history').hidden=true;
};
function record(title,content,blob){
  const row=document.createElement('article');
  const label=document.createElement('small');
  label.textContent=title;
  row.append(label,content);
  if(blob){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download=content;
    a.textContent='Save file';
    row.append(document.createElement('br'),a);
  }else if(title==='Received text'){
    const copy=document.createElement('button');
    copy.textContent='Copy';
    copy.onclick=async()=>{
      try{await navigator.clipboard.writeText(content);copy.textContent='Copied'}
      catch{copy.textContent='Select and copy manually'}
    };
    row.append(document.createElement('br'),copy);
  }
  $('items').prepend(row);
  $('history').hidden=false;
  row.scrollIntoView({block:'nearest'});
}
function stop(reason){
  $('disconnect')?.remove();
  peer?.destroyed || peer?.disconnect();
  clearTimeout(timer);
  ready=false;
  pending?.reject(new Error(reason));
  pending=incoming=null;
  const old=link;
  link=null;
  old?.close();
  $('status').className='';
  $('status').textContent='Offline';
  $('pair').hidden=true;
  $('progress').textContent=reason+' ';
  const retry=document.createElement('button');
  retry.textContent='Start again';
  retry.onclick=()=>location.reload();
  $('progress').append(retry);
  update();
}
// Wait for receipt before removing anything from the sender's queue.
function acknowledged(packet){
  return new Promise((resolve,reject)=>{
    pending={resolve,reject};
    timer=setTimeout(()=>stop('Transfer timed out.'),60000);
    link.send(packet);
  });
}
async function send(files){
  busy=true;
  update();
  try{
    if(!files){
      const text=$('note').value;
      await acknowledged({kind:'text',text});
      record('Sent text',text);
      if($('note').value===text)$('note').value='';
    }else{
      while(selected.length){
        const f=selected[0];
        link.send({kind:'start',name:f.name,size:f.size});
        for(let i=0;i<f.size;i+=12000){
          while(link.dataChannel.bufferedAmount>524288 || link.bufferSize>32)
            await new Promise(resolve=>setTimeout(resolve,25));
          const bytes=await f.slice(i,i+12000).arrayBuffer();
          link.send({kind:'chunk',bytes});
          report('Sending '+f.name+' · '+Math.floor(100*(i+bytes.byteLength)/f.size)+'%');
        }
        await acknowledged({kind:'end'});
        record('Sent file',f.name);
        selected.shift();
      }
    }
    report('Received by the other device.');
  }catch{
    if(link)stop('Transfer interrupted.');
  }finally{
    busy=false;
    select(selected);
  }
}
$('files').onclick=()=>send(true);
$('message').onclick=()=>send(false);
function receive(p){
  if(!ready && p?.kind==='paired'){
    clearTimeout(timer);
    ready=true;
    $('pair').hidden=true;
    $('send').style.gridColumn='1 / -1';
    $('status').textContent='Direct connection';
    $('status').className='live';
    report('Ready to send and receive.');
    const end=document.createElement('button');
    end.textContent='Disconnect';
    end.id='disconnect';
    end.onclick=()=>stop('Disconnected.');
    $('send').prepend(end);
    end.style.float='right';
    update();
    return;
  }
  if(!ready || !p)return;
  if(p.kind==='ack' && pending){
    clearTimeout(timer);
    pending.resolve();
    pending=null;
    return;
  }
  if(p.kind==='text' && typeof p.text==='string' && p.text.length<=3000){
    record('Received text',p.text);
  }else if(p.kind==='start' && !incoming && typeof p.name==='string' && p.name.length<=512 &&
    Number.isInteger(p.size) && p.size>=0 && p.size<=limit){
    incoming={name:p.name,size:p.size,parts:[],length:0};
    return;
  }else if(p.kind==='chunk' && incoming && p.bytes instanceof ArrayBuffer && p.bytes.byteLength &&
    incoming.length+p.bytes.byteLength<=incoming.size){
    incoming.parts.push(p.bytes);
    incoming.length+=p.bytes.byteLength;
    report('Receiving '+incoming.name+' · '+Math.floor(100*incoming.length/incoming.size)+'%');
    return;
  }else if(p.kind==='end' && incoming && incoming.length===incoming.size){
    record('Received file',incoming.name,new Blob(incoming.parts,{type:'application/octet-stream'}));
    incoming=null;
    report('File received. Save it below before leaving.');
  }else return stop('Unexpected transfer data.');
  link.send({kind:'ack'});
}
function attach(c,host){
  if(link){c.on('open',()=>c.close());return}
  link=c;
  $('join').disabled=true;
  $('status').textContent='Pairing…';
  timer=setTimeout(()=>stop('No direct connection. Try the same Wi-Fi.'),45000);
  c.on('close',()=>{if(link===c)stop('Device disconnected.')});
  c.on('error',()=>{if(link===c)stop('Connection failed.')});
  c.on('data',data=>{if(link===c && (!host || ready))receive(data)});
  c.on('open',()=>{
    if(c!==link)return c.close();
    if(host){
      if(!confirm('Allow pairing? Only accept if you just started pairing on your other device.'))return stop('Pairing declined.');
      c.send({kind:'paired'});
      receive({kind:'paired'});
    }else report('Approve pairing on the other device.');
  });
}
function join(target){
  if(link)return;
  if(!/^\d{8}$/.test(target) || target===code)return report('Enter the eight digits from the other device.');
  attach(peer.connect(prefix+target,{reliable:true}),false);
}
document.querySelector('form').onsubmit=e=>{e.preventDefault();join($('target').value.replace(/\s/g,''))};
function start(){
  if(!window.Peer)return stop('Could not load PeerJS. Check your internet connection.');
  peer=new Peer(prefix+code,{
    secure:true,
    // STUN discovers network addresses. Never configure a TURN relay.
    config:{iceServers:[{urls:'stun:stun.l.google.com:19302'}]}
  });
  peer.on('error',e=>{if(!ready)stop(e.type==='peer-unavailable'?'Code unavailable. Check the other device.':'Could not connect to the pairing service.')});
  peer.on('connection',c=>attach(c,true));
  peer.on('open',()=>{
    $('status').textContent='Waiting';
    $('code').textContent=code.slice(0,4)+' '+code.slice(4);
    $('join').disabled=false;
    const target=location.hash.slice(1);
    if(target){
      history.replaceState(null,'',location.pathname);
      join(target);
    }
    if(window.qrcode && location.protocol==='https:'){
      const qr=qrcode(0,'M');
      qr.addData(location.origin+location.pathname+'#'+code);
      qr.make();
      $('qr').innerHTML=qr.createSvgTag(4,16);
    }else $('hint').textContent='Open this page on both devices and enter one code below.';
  });
}
start();
