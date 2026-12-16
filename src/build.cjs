'use strict';
// Quiver / DL2. Generate a patch from the local UI scripts. No game textures or binaries.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const assert = require('node:assert/strict');
// Only an explicit diagnostic build should show the input source and mouse coordinates.
const publicBuild = process.env.QUIVER_RELEASE !== '0';
const base = path.resolve(__dirname, 'original'), dst = path.resolve(__dirname, publicBuild ? 'public-mod' : 'mod');
const input = 'scripts/inputs/inputs_gui.scr';
const group = 'gui/hud_pc/quick_select_group_pc.gui', wheel = 'gui/hud_pc/quick_select_wheel_pc.gui';
const sources = {
  [input]: 'a6bb41c9d3c25f15d660c4846f8cdb69572fed850a78ddd32631f85179116c62',
  [group]: '12c34714e039bd25f10ee9feaa57c309f1c8bdbcd2d7356050c4af928769fcbd',
  [wheel]: 'dd657eaa953891ae8bfd0d93a13af31668db9192380ed488680fbd8cf711d26b'
};
const raw = {};
for (const [file, hash] of Object.entries(sources)) {
  const b = fs.readFileSync(path.join(base, file));
  assert.equal(crypto.createHash('sha256').update(b).digest('hex'),hash, 'Unexpected game UI version: '+file);
  raw[file] = b.toString('utf8');
}
function save(file, str) {
  const dest = path.join(dst,file);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.writeFileSync(dest,str);
}
function once(s,part,r) {
  assert.equal(s.split(part).length,2,'Ambiguous replacement: '+part);
  return s.replace(part,()=>r);
}
// The selector bindings in the keyboard preset are HUD actions. Use independent GUI
// actions in the CommonGui_keyboard layout, keeping reload, repair and key 3 intact.
const hot = '_ACTION_QUICK_BOLTS', axisX='_ACTION_GUI_MOUSE_X_AXIS', axisY='_ACTION_GUI_MOUSE_Y_AXIS';
const scrollUp='_ACTION_SELECT_ARROW2',scrollDown='_ACTION_SELECT_ARROW3';
const slotActions=['_ACTION_SELECT_BOLT1','_ACTION_SELECT_BOLT2','_ACTION_SELECT_BOLT3',
  '_ACTION_SELECT_BOLT4','_ACTION_SELECT_ARROW1','_ACTION_SELECT_ARROW4','_ACTION_QUICK_ARROWS'];
const key = process.env.QUIVER_KEY || '4';
const holdSeconds = 0.18;
assert.match(key,/^(4|Y|GRAVE)$/);
const insert = [
  '// Quiver. Arrow selector, keyboard and mouse',
  'AddAction('+hot+', EInputTarget_GUI, EInputDevice_Keyboard, false, EKey__'+key+', false, false);',
  'AddAction('+scrollUp+', EInputTarget_GUI, EInputDevice_Mouse, false, EKey__MOUSE_WHEEL_UP, false, false);',
  'AddAction('+scrollDown+', EInputTarget_GUI, EInputDevice_Mouse, false, EKey__MOUSE_WHEEL_DN, false, false);',
  ...slotActions.map((action,i)=>'AddAction('+action+', EInputTarget_GUI, EInputDevice_Keyboard, false, EKey__NUMPAD'+(i+1)+', false, false);'),
  // Compact keyboards: top-row 5 is the same direct selection as keypad 3.
  'AddAction('+slotActions[2]+', EInputTarget_GUI, EInputDevice_Keyboard, false, EKey__5, false, false);',
  // Both keyboard layouts are loaded by inputs.scr. Send just the native
  // bow cancellation action to the player. Keep V and the other V actions
  // in common_keyboard intact. A tap never reaches the native hold time.
  'AddAction(_ACTION_CANCEL_ARROW, EInputTarget_Player, EInputDevice_Keyboard, false, EKey__'+key+', false, false) { HoldTime('+holdSeconds+'); }',
  ''
].join('\r\n\t\t\t');
const marker = 'AddAction(_ACTION_GUI_MOUSE_X_AXIS,';
save(input,once(raw[input],marker,insert+marker));
let serial=0;
const uuid=()=>'{1782cc0b-fd7e-44be-bc2a-'+String(++serial).padStart(12,'0')+'}';
const comp = (kind,opt={})=>({class:'gui::'+kind,uuid:uuid(),...opt});
const f = n=>Number(n).toFixed(6);
function box(Id,w,h,x=0,y=0,elem={},extras=[],children=[]) {
  return {class:'gui::IGroup',uuid:uuid(),Id, components:[
    comp('IElementComponent',elem),
    comp('ILayoutComponent',{Width:f(w),Height:f(h),MarginAnchorX:'Center',MarginAnchorY:'Center',MarginLeft:f(x),MarginTop:f(y)}),
    ...extras],...(children.length?{objects:children}:{})};
}
function label(id,str,size,y,color='F2F1E9FF',width=280,h=38) {
  return box(id,width,h,0,y,{},[comp('ITextComponent',{TextValue:str,AlignmentY:'Center',AlignmentX:'Center',
    DropShadow:'1',Outline:'1',OutlineSize:'0.700000',OutlineColor:'000000B0',ShadowOffset:'1.500000 1.500000',TextColorMul:color,Multiline:'0',FontSize:f(size),FontStyle:'Bold'})]);
}
const val=x=>x && typeof x==='object'?x:{value:String(x)};
const ref=(id,prop='Result',def=0)=>({src_node:id,src_prop:prop,value:String(def)});
const get=id=>ref(id,'Value');
const data=(field)=>({type:'DataContext',class:'GuiQuickSelectWheelController',...(field?{field}:{})});
const game=(cls,src,field)=>({type:'GameData',class:cls,datasource_path:src,field});
const logic='gui::ILogicComponent', el='gui::IElementComponent', lay='gui::ILayoutComponent', recv='gui::IInputReceiverComponent';
const textComp='gui::ITextComponent', img='gui::IImageComponent';
function ctrl(root,element,component_class,field) {
  let o=root;
  if(element!=='.') for(const id of element.split('/')) {
    o=o.objects.find(v=>v.Id===id);
    assert.ok(o,'Missing element: '+element);
  }
  return {type:'GuiComponent',element,element_uuid:o.uuid,component_class,...(field?{field}:{})};
}
const list=a=>JSON.stringify(a).slice(1,-1);
class Graph {
  constructor(file) {
    this.file=file;this.s=raw[file]; this.root=JSON.parse(this.s);
    this.built=[];this.vars=[];this.added=[];this.start=401;
    this.old=this.root.components.find(c=>c.class===logic).data.find(d=>d.nodes).nodes;
  }
  add(o){ this.added.push(o);this.root.objects.unshift(o); }
  field(name,type='int',init=0){this.vars.push({name,type,value:String(init)});}
  component(p,c,field){return ctrl(this.root,p,c,field);}
  v(name){return this.component('.',logic,name);}
  node(kind,opt={}) {
    const id=this.start+this.built.length;
    this.built.push({type:'CAction'+kind,id,...opt,meta:{x:8000+280*((id-this.start)%14),y:150*((id-this.start)/14|0)}});
    return id;
  }
  peek(id){return this.built[id-this.start];}
  link(id,fields){Object.assign(this.peek(id),fields);return id;}
  sequence(...ops){
    ops=ops.flat().filter(x=>x!=null);
    if(ops.length===1)return ops[0];
    assert.ok(ops.length);
    if(ops.length>6) ops=[...ops.slice(0,5),this.sequence(...ops.slice(5))];
    const sequence=ops.slice(1).map((_,i)=>'Action'+(i+1));
    return this.node('Sequence',{...Object.fromEntries(ops.map((n,i)=>['Action'+i,n])),sequence});
  }
  branch(cond,yes,no){return this.node('Branch',{Condition:val(cond),...(yes?{True:yes}:{}),...(no?{False:no}:{})});}
  read(t,field_path,def=0,options={}){return ref(this.node('Get'+t,{field_path,...options}),'Value',def);}
  write(t,field_path,value,options={}){return this.node('Set'+t,{Value:val(value),field_path,...options});}
  readVar(name,t='Int'){return this.read(t,this.v(name));}
  writeVar(name,value,t='Int'){return this.write(t,this.v(name),value);}
  unary(t,x){return ref(this.node(t,{Value:val(x)}));}
  op(t,a,b,opt={}){return ref(this.node(t,{Value1:val(a),Value2:val(b),...opt}));}
  cmp(a,c,b,t='Int'){return this.op('Compare'+t,a,b,{Comparator:val(c)});}
  and(...a){return a.reduce((x,y)=>this.op('And',x,y));}
  or(...a){return a.reduce((x,y)=>this.op('Or',x,y));}
  not(x){return this.unary('Not',x);}
  emit(name,opts={}){return this.node('EmitGameDataEvent',{...opts,field_path:data(),msg_rtti:'QuickSelect'+name+'Evt'});}
  edit(id,part,repl) {
    // Keep the original token stream intact. Some stock nodes have two keys named "type".
    const n=this.old.find(x=>x.id===id);
    const start=this.s.indexOf('{"type":"'+n.type+'","id":'+id+',');
    assert.ok(start>=0);
    const stop=this.s.indexOf('},{"type":"CAction',start);
    assert.ok(stop>start);
    this.s=this.s.slice(0,start)+once(this.s.slice(start,stop),part,repl)+this.s.slice(stop);
  }
  finish(){
    let s=this.s;
    if(this.vars.length){
      assert.equal(s.split('"dyn_fields":[').length,3);
      s=s.replaceAll('"dyn_fields":[','"dyn_fields":['+list(this.vars)+',');
    }
    // First objects array is the root. Preserve the order of the rest of the stock UI.
    s=s.replace('"objects":[',()=>'"objects":['+list(this.added)+',');
    s=s.replace('"nodes":[',()=>'"nodes":['+list(this.built)+',');
    const j=JSON.parse(s), nodes=j.components.find(c=>c.class===logic).data.find(d=>d.nodes).nodes;
    const ids=new Set(nodes.map(n=>n.id));
    assert.equal(ids.size,nodes.length);
    for (const n of this.built){
      for (const [key,x] of Object.entries(n)){
        if(x&&x.src_node!=null)assert.ok(ids.has(x.src_node),'Bad source '+x.src_node);
        if(/^(Next|True|False|Success|Failed|Action\d+)$/.test(key))assert.ok(ids.has(x),'Bad flow '+x);
      }
      if(n.field_path?.type==='GuiComponent')assert.deepEqual(ctrl(j,n.field_path.element,n.field_path.component_class,n.field_path.field),n.field_path);
    }
    save(this.file,s);
    console.log(this.file, this.built.length+' new nodes, '+this.vars.length+' fields');
  }
}
// The group owns exactly one weapon wheel. Pass the held state only to this instance.
{
  const g=new Graph(group);
  // The wheel symbol is instantiated four times. Put all input bindings on
  // the single group that actually owns the hotkey, outside the hidden panels.
  const bindings=[['dx',axisX],['dy',axisY],['prev',scrollUp],['next',scrollDown],
    ['wheel','_ACTION_GUI_MOUSE_WHEEL'],...slotActions.map((a,i)=>['slot'+i,a])];
  g.add(box('quiverKey',1,1,0,0,{},[comp('IInputReceiverComponent',{SpecificAction:hot})],
    bindings.map(([id,SpecificAction])=>box(id,1,1,0,0,{},[comp('IInputReceiverComponent',
      {SpecificAction,ReceiveHandledInputs:'1'})]))));
  g.field('qListening','bool');g.field('qStamp');
  // The unmodified keyboard preset maps 4 to both of these actions. Mask
  // only while the bow HUD is active, including the frame *before* key-down.
  if(key==='4')g.add(box('quiverBow',1,1,0,0,{Visible:'0'},[],[
    '_ACTION_CYCLE_FIREARM_SHOOT_MODE','_ACTION_GUI_CYCLE_FIREARM_SHOOT_MODE'
  ].map((InputAction,i)=>box('mode'+i,1,1,0,0,{},[comp('CInputActionBlockerComponent',{InputAction})]))));
  const held=g.component('weapon_wheel',logic,'qHeld');
  const interrupted=g.component('weapon_wheel',logic,'qInterrupted');
  const trigger=g.node('OnInput',{State:val('Any'),field_path:g.component('quiverKey',recv)});
  const bowType=g.read('EnumECrosshairType',game('GuiCrosshairData','m_PlayerData.m_CrosshairData','m_CrosshairType'),'None');
  const bow=ref(g.node('CompareEnum',{wc_spec_type:[{wc_id:0,wc_type_vec:'Enum',wc_type_nvec:'Unknown',wc_subtype:'ECrosshairType'}],
    Comparator:val('Equal'),Value:bowType,'Other Value':val('Bow')}));
  const canOpen=g.and(get(13),bow,g.not(g.read('Bool',game('GuiQuickSelectWheelController','m_WheelManager.m_WeaponWheel','m_ShouldBeVisible'))));
  if(key==='4'){
    const mask=g.component('quiverBow',el,'Visible');
    const onBow=g.and(get(13),bow);
    g.node('OnFrame',{Next:g.branch(onBow,g.branch(g.not(g.read('Bool',mask)),g.write('Bool',mask,1)),
      g.branch(g.read('Bool',mask),g.write('Bool',mask,0)))});
  }
  const down=g.sequence(g.write('Bool',interrupted,0),g.writeVar('qListening',1,'Bool'),g.write('Bool',held,1));
  const up=g.sequence(g.writeVar('qListening',0,'Bool'),g.write('Bool',held,0));
  g.link(trigger,{Next:g.branch(g.cmp(get(trigger),'Greater',0.5,'Float'),g.branch(canOpen,down),up)});
  const peer=name=>g.component('weapon_wheel',logic,'q'+name);
  const listening=g.readVar('qListening','Bool');
  for(const [index,[id]] of bindings.entries()){
    const analog=['dx','dy','wheel'].includes(id);
    const event=g.node('OnInput',{field_path:g.component('quiverKey/'+id,recv),State:val(analog?'Any':'Pressed')});
    const send=g.sequence(g.write('Float',peer('Delta'),analog?get(event):1),
      g.write('Int',peer('Command'),index+1),
      g.writeVar('qStamp',g.op('AddInt',g.readVar('qStamp'),1)),g.write('Int',peer('Pulse'),g.readVar('qStamp')));
    const nonzero=g.not(g.cmp(get(event),'Equal',0,'Float'));
    g.link(event,{Next:g.branch(analog?g.and(listening,nonzero):listening,send)});
  }
  // Recover if the HUD disappears or a menu takes focus during the gesture.
  g.node('OnFieldChanged',{field_path:g.component('.','hud::CHudComponent','CanBeShown'),Next:g.branch(g.not(get(13)),
    g.sequence(g.write('Bool',interrupted,1),up))});
  g.finish();
}
// Fixed visual slots use the game's HudIcon and localization identifiers. Match by
// texture, never by the order of the native list (which skips some locked types).
// Only the neutral ring texture is tinted. Icons, labels, focus and equipped
// indicators keep their own colors even with an empty inventory slot.
const arrows=[
  ['ammo_arrow','&Ammo_Arrow_N&','E1E5EAFF'],
  ['ammo_arrow_electricity','&Ammo_Arrow_Shock_N&','FFF54AFF'],
  ['ammo_arrow_explosive','&Ammo_Arrow_Explosive_N&','FF352AFF'],
  ['ammo_arrow_bleeding','&Ammo_Arrow_Bleeding_N&','F04BCBFF'],
  ['ammo_arrow_poison','&Ammo_Arrow_Toxic_N&','50F44AFF'],
  ['ammo_arrow_infecting','&Ammo_Arrow_Infecting_N&','2A781BFF'],
  ['ammo_arrow_fire','&Ammo_Arrow_Fire_N&','FF752FFF']
];
const N=arrows.length;
const theta=i=>Math.PI*2*i/N;
const unit=i=>[+Math.sin(theta(i)).toFixed(7),+(-Math.cos(theta(i))).toFixed(7)];
const turn=angle=>({RenderPivot:'0.500000 0.500000 0.000000',
  RenderRotation:'0.000000 0.000000 '+f(Math.sin(angle/2))+' '+f(Math.cos(angle/2))});
const texture=(id,name,w,h,x,y,props={},image={})=>box(id,w,h,x,y,props,[comp('IImageComponent',{Texture:name,...image})]);
const sector=(id,i,r,w,h,tex,extra={},image={})=>{
  const [x,y]=unit(i);
  return texture(id,tex,w,h,r*x,r*y,{...turn(theta(i)+Math.PI/2),...extra},image);
};
// wheel_rarity_element_symbol_pc.gui places a 180x360 image inside a
// 578x578 symbol with a 1.1 render scale. Match the native circle by
// scaling both axes and its offset together, then clip to the slot.
// The engine's circle_mask is a red-channel mask, never a color layer.
const rimRadius=307,rarityScale=1.1*rimRadius/325;
const rarityRadius=(578/2+43.594872-180/2)*rarityScale;
const rarityOffset=(578/2-107.259804-360/2)*rarityScale;
const halfAngle=Math.PI/N,halfBox=160;
const rotatePoint=(a,x,y)=>[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)];
const edgeMask=()=>comp('IMaskComponent',{MaskTexture:'white',MaskChildren:'1'});
function sectorClip(id,i){
  const a=theta(i)+halfAngle;
  return box(id,2*halfBox,2*halfBox,...rotatePoint(a,-halfBox,-halfBox),turn(a),[edgeMask()]);
}
function clipLeft(o){
  const a=-2*halfAngle;
  // Resolve the left edge in the right edge's local space. Both clip
  // planes pass through the centre of the wheel, at +/- pi/7.
  const [x,y]=rotatePoint(a,halfBox,-halfBox);
  const left=box('leftEdge',2*halfBox,2*halfBox,x+halfBox,y+halfBox,turn(a),[edgeMask()]);
  o.objects=[left];
  return left;
}
function fillTint(o,i){
  const left=clipLeft(o);
  const [u,v]=rotatePoint(halfAngle,rarityOffset,-rarityRadius);
  const layer=(id,props={},image={})=>texture(id,'wheel_common',180*rarityScale,360*rarityScale,
    u-halfBox,v+halfBox,{...turn(Math.PI/2+halfAngle),...props},
    {ImageColorMul:arrows[i][2],...image});
  // Color multiplication alone darkens the grey grain. Reinforce only
  // special types with the same masked pattern, never a flat rectangle.
  left.objects=i===0?[layer('grain')]:[
    layer('accent',{Opacity:'0.580000'},{BlendMode:'Additive'}),layer('grain')];
}
{
  const g=new Graph(wheel);
  for(const name of ['Held','Active','Pending','Closing','HasData','Tried','Moved','Found','Showing','Interrupted','Pointer'])g.field('q'+name,'bool');
  for(const name of ['Polled','CursorLease','WasEnabled','WasShown','Scrolled','Forward','PressedZ','OwnsWheel'])g.field('q'+name,'bool');
  for(const name of ['X','Y','Scale','Delta','EventX','EventY','PointX','PointY'])g.field('q'+name,'float','0.000000');
  for(const name of ['Checking','Queued','Retry','InFlight','WaitCancel'])g.field('q'+name,'bool');
  for(const name of ['Elapsed','SinceStep','CheckAge','MismatchAge','RequestAge','ReadyAge'])g.field('q'+name,'float','0.000000');
  for(const name of ['Steps','Rows','Pulse','Command'])g.field('q'+name);
  if(!publicBuild)g.field('qSignals');
  for(const name of ['Target','Goal','Prev','Equipped','Stock','Selected','Origin','Observed',
    'Requested','Named','Marked','AtIndex','Choice','Candidate','First','ScanType','NamedRow','BowSlot','Seen',
    'ExpectedStep','InterruptedFrom'])g.field('q'+name,'int',-1);
  g.field('qNativeName','string','');
  g.field('qBowIcon','string','');
  const slots=[],markers=[],tints=[],arcClips=[];
  for(let i=0;i<N;i++){
    const [icon]=arrows[i], [x,y]=unit(i);
    g.field('qIdx'+i,'int',-1);
    g.field('qQty'+i,'int',-1);
    g.field('qCache'+i,'int',-1);
    slots.push(box('item'+i,124,132,237*x,237*y,{},[comp('IMouseReceiverComponent')],[
      label('qty','-',22,42,'FFFFFFFF',112,32),
      texture('icon',icon,92,92,0,-12,{Opacity:'0.740000'})
    ]));
    // Clip a hollow stroke at the two selection boundaries. The native
    // wheel_focus sprite also includes a panel that showed as a grey box.
    const side=sign=>{
      const a=theta(i)+sign*Math.PI/N;
      return texture(sign>0?'right':'left','wheel_line',144,6,238*Math.sin(a),-238*Math.cos(a),
        {...turn(a-Math.PI/2),Opacity:'0.980000'},{BlendMode:'Additive'});
    };
    const arc=sectorClip('arc',i);
    arcClips.push(clipLeft(arc));
    markers.push(box('hot'+i,680,680,0,0,{Visible:'0'},[],[side(-1),side(1),arc]));
    markers.push(sector('equipped'+i,i,155,24,136,'wheel_selected',{Visible:'0'}));
    tints.push(sectorClip('tint'+i,i));
  }
  const outer=Array.from({length:4},(_,j)=>{
    const a=j*Math.PI/2;
    return texture('rim'+j,'wheel_outer_bg',475,204,229*Math.sin(a),-229*Math.cos(a),turn(a));
  });
  const blockers=['_ACTION_TURN_LEFT','_ACTION_TURN_RIGHT','_ACTION_LOOK_UP','_ACTION_LOOK_DOWN',
    '_ACTION_EQUIPEMENT_NEXT','_ACTION_EQUIPEMENT_PREV'];
  // Keep the native GUI axes live. Block only camera and equipment scrolling.
  const panel=box('quiver',680,680,0,0,{Visible:'0'},[comp('IMouseReceiverComponent',{TrackMouseOutside:'1'})],[
    ...blockers.map((InputAction,i)=>box('axisGuard'+i,1,1,0,0,{},[comp('CInputActionBlockerComponent',{InputAction})])),
    ...slots,
    label('name','&MInv_SwitchAmmo&',22,-23,'F2F1ECFF',310,46),
    label('amount','',28,23,'F7C04EFF',220,42),
    ...(publicBuild?[]:[label('signal','',13,82,'CFCFCFFF',300,22)]),
    ...markers,
    box('ring',rimRadius*2,rimRadius*2,0,0,{},[comp('IMaskComponent',{MaskTexture:'circle_mask',MaskChildren:'1'})],tints),
    ...outer,texture('center','wheel_inner_bg',474,474,0,0)
  ]);
  g.add(panel);
  // The HUD directions and the GUI mouse axes are independent input paths.
  // Suppress both only for the hidden native wheel, after 4 has been released.
  const nativeAxes=[1,2,3,4].map(i=>'_ACTION_SELECT_PRIMARY'+i).concat(axisX,axisY);
  g.add(box('quiverCommit',1,1,0,0,{Visible:'0'},[],nativeAxes.map((InputAction,i)=>
    box('native'+i,1,1,0,0,{},[comp('CInputActionBlockerComponent',{InputAction})]))));
  // Keep the draw guard independent of the visible panel. When the player
  // releases 4 before the mouse, wait for a fresh click to start a new draw.
  const drawActions=['_ACTION_FIRE_WEAPON','_ACTION_ATTACK_TRIGGER_R','_ACTION_CHARGE_ATTACK'];
  g.add(box('quiverDrawLock',1,1,0,0,{Visible:'0'},[],drawActions.map((InputAction,i)=>
    box('draw'+i,1,1,0,0,{},[comp('CInputActionBlockerComponent',{InputAction})]))));
  // Allocate background-only children last to preserve every existing
  // element reference in the input and selection graphs.
  tints.forEach(fillTint);
  for(const left of arcClips){
    // The wheel origin is the bottom-left corner of this clip.
    left.objects=[texture('curve','line_circle_200px',358,358,-halfBox,halfBox,{},
      {ImageColorMul:'F6F5EFFF'})];
  }
  const getV=(name,t='Int')=>g.readVar('q'+name,t);
  const put=(name,v,t='Int')=>g.writeVar('q'+name,v,t);
  const b=n=>getV(n,'Bool'), flag=(n,v)=>put(n,v,'Bool');
  const fl=n=>getV(n,'Float'), num=(n,v)=>put(n,v,'Float');
  const ui=(p,c,name)=>g.component('quiver'+(p?'/'+p:''),c,name);
  const vis=(p,v)=>g.write('Bool',ui(p,el,'Visible'),v);
  const txt=(p,v)=>g.write('String',ui(p,textComp,'TextValue'),v);
  const alpha=(p,v)=>g.write('Float',ui(p,el,'Opacity'),v);
  const eq=(x,y)=>g.cmp(x,'Equal',y),gt=(x,y)=>g.cmp(x,'Greater',y),lt=(x,y)=>g.cmp(x,'Less',y);
  const plus=(x,v=1)=>g.op('AddInt',x,v),add=(a,x)=>g.op('AddFloat',a,x),mul=(a,x)=>g.op('MultiplyFloat',a,x);
  const nonnull=p=>ref(g.node('IsNotNull',{Pointer:p}));
  const toString=x=>ref(g.node('IntToString',{Value:x,Format:val('%d')}),'Result','');
  const choose=(test,yes,no,type='Float')=>ref(g.node('SelectUsingBool',{
    wc_spec_type:[{wc_id:0,wc_type_vec:type,wc_type_nvec:type+'Vector'}],
    Selector:test,'Value on True':val(yes),'Value on False':val(no)}),'Result',type==='String'?'':0);
  const switchOn=(type,x,cases,other)=>g.node('Switch'+type,{Value:x,...Object.fromEntries(cases),
    ...(other?{Default:other}:{}),switch_val:cases.map(([v])=>({switch_name:String(v),switch_val_keyword:v}))});
  const byIcon=(v,action)=>switchOn('String',ref(g.node('StrToLower',{Value:v}),'Result',''),
    arrows.map(([tex],i)=>[tex,action(i)]));
  const spec=cls=>[{wc_id:0,wc_type_vec:'RawPtr',wc_type_nvec:'RawPtrVector',wc_subtype:cls}];
  const at=(cls,vector,i)=>ref(g.node('VectorGetElementAt',{wc_spec_type:spec(cls),Index:val(i),Vector:vector}),'Element','');
  const decompose=(ptr,cls)=>g.node('DecomposeClass',{Pointer:ptr,rtti:cls});
  const active=b('Active'),held=b('Held'),pending=b('Pending'),closing=b('Closing'),hasData=b('HasData');
  // Use the stock HUD's OnFrame delta (seconds). Counting frames cut off
  // multi-slot requests on machines running faster than the video capture.
  const frame=g.node('OnFrame');
  const dt=g.op('MaxFloat',ref(frame,'delta t','0.000000'),0.001);
  const advanceTime=name=>num(name,add(fl(name),dt));
  const before=(name,seconds)=>g.cmp(fl(name),'Less',seconds,'Float');
  const checking=b('Checking'),queued=b('Queued'),retry=b('Retry'),inFlight=b('InFlight');
  const cancelCheck=g.sequence(flag('Checking',0),flag('Queued',0));
  // Only release starts this clock. Busy signals, reopening the menu and
  // passive HUD checks all consume the same budget.
  const canResume=before('RequestAge',1.65),withinBudget=before('RequestAge',2.0);
  const steps=getV('Steps'),observed=getV('Observed'),origin=getV('Origin');
  const guard=v=>g.write('Bool',g.component('quiverCommit',el,'Visible'),v);
  const state=action=>ref(g.node('GetEGameActionState',{Action:val(action)}),'Result','0.000000');
  const bowType=g.read('EnumECrosshairType',game('GuiCrosshairData','m_PlayerData.m_CrosshairData','m_CrosshairType'),'None');
  const crosshairIs=type=>ref(g.node('CompareEnum',{wc_spec_type:[{wc_id:0,wc_type_vec:'Enum',wc_type_nvec:'Unknown',wc_subtype:'ECrosshairType'}],
    Comparator:val('Equal'),Value:bowType,'Other Value':val(type)}));
  const bow=crosshairIs('Bow');
  const lockField=g.component('quiverDrawLock',el,'Visible');
  const lockDraw=g.write('Bool',lockField,1);
  // Read the unblocked GUI mouse channel. Polling FIRE_WEAPON here would
  // report zero as a consequence of our own blocker.
  const mouseDown=g.cmp(state('_ACTION_GUI_MOUSE_LMB'),'Greater',0.5,'Float');
  const hudLive=g.and(get(301),get(298),g.not(b('Interrupted')));
  const bowHUD=g.and(bow,hudLive);
  const drawBlocked=g.read('Bool',lockField);
  const freshDraw=g.and(mouseDown,g.not(drawBlocked));
  const unlockIfDone=g.branch(drawBlocked,
    g.branch(g.not(g.and(bowHUD,g.or(b('Showing'),pending,mouseDown))),
      g.write('Bool',lockField,0)));
  const mx=fl('X'),my=fl('Y'),target=getV('Target'),goal=getV('Goal'),stock=getV('Stock');
  const requested=getV('Requested'),choice=getV('Choice'),candidate=getV('Candidate');
  const equipped=get(258),focused=get(84),nativeFocus=ref(88,'Value','');
  const validSlot=g.and(gt(equipped,-1),lt(equipped,4));
  const bowSlot=getV('BowSlot'),ownsWheel=b('OwnsWheel');
  const slotUnchanged=g.or(lt(bowSlot,0),g.not(validSlot),eq(bowSlot,equipped));
  const rightField=field=>game('GuiWeaponSelectorItem','m_PlayerData.m_WeaponSelectorWidget.m_RightSlot',field);
  const weaponIcon=g.read('String',rightField('m_Icon'),'');
  const heldIcon=g.read('String',g.v('qBowIcon'),'');
  const haveIcons=g.and(g.unary('StringNotEmpty',weaponIcon),g.unary('StringNotEmpty',heldIcon));
  const sameIcon=g.cmp(weaponIcon,'Equal',heldIcon,'String');
  const compatible=g.and(slotUnchanged,g.or(g.not(haveIcons),sameIcon));
  // None can be a transient reticle state, but it can also mean melee.
  // Only wait on it with both the original slot and weapon icon intact.
  // Never open or advance a deferred selection without an actual Bow HUD.
  const hiddenReticle=g.and(crosshairIs('None'),validSlot,eq(bowSlot,equipped),haveIcons,sameIcon);
  const canKeep=g.and(hudLive,compatible,g.or(bow,hiddenReticle),g.not(ref(41)));
  const mayWait=g.and(canResume,canKeep,g.not(held),g.not(freshDraw));
  const same=g.and(validSlot,eq(bowSlot,equipped),eq(focused,equipped),nonnull(nativeFocus));
  // The standard in/out animation makes group3 visible, enables the two stock
  // Player blockers, hides HUD groups and drives three post-process values. Skip
  // that path entirely for Quiver. None of the native wheel's controls are rescaled.
  const noEffects=g.sequence(...['m_MenuBlurValue','m_Desaturate','m_SlomoValue'].map(p=>g.write('Float',data(p),'0.000000')));
  const quiverIn=g.branch(pending,noEffects,25);
  g.edit(24,'"True":25','"True":'+quiverIn);
  const onFade=g.branch(pending,noEffects,132);
  g.edit(10,'"Next":132','"Next":'+onFade);
  const wants=g.or(g.and(ref(41),g.not(active)),g.and(pending,g.not(closing)));
  g.edit(300,'"Value2":{"src_node":41,','"Value2":{"src_node":'+wants.src_node+',');
  // The HUD normally leaves the PC cursor disabled. Save both flags before
  // showing Quiver, and put them back before any native selection or cancel.
  const cursorField=name=>game('GuiCursorController','m_CursorController',name);
  const pc=cursorField('m_PcCursorEnabled'),visible=cursorField('m_ShowPCCursor');
  const pcEnabled=g.read('Bool',pc),pcShown=g.read('Bool',visible);
  const enableCursor=g.sequence(flag('WasEnabled',pcEnabled),flag('WasShown',pcShown),
    flag('CursorLease',1),g.write('Bool',pc,1),g.write('Bool',visible,1));
  const releaseCursor=g.branch(b('CursorLease'),g.sequence(flag('CursorLease',0),
    g.write('Bool',visible,b('WasShown')),g.write('Bool',pc,b('WasEnabled'))));
  const restore=g.sequence(vis('',0),guard(0),flag('Showing',0),releaseCursor,flag('Pending',0),
    flag('HasData',0),flag('InFlight',0),flag('Closing',0),flag('Active',0),unlockIfDone);
  const stopNative=g.write('Bool',data('m_WantsToBeOpen'),0);
  const abort=g.branch(pending,g.sequence(flag('Closing',1),stopNative,g.emit('CloseRequest'),restore),restore);
  // Q/E changes ammo immediately, even when the stock menu is dismissed
  // with Esc. Never confirm the weapon under the mouse on a Quiver release.
  // Keep the focus guard in place until the close event on the next frame.
  const accept=g.branch(g.and(ref(303),same,hasData,gt(stock,0),eq(choice,requested),eq(choice,candidate)),
    g.sequence(flag('Closing',1),stopNative),abort);
  // The HUD can publish the actual type ~0.3 s after the menu has moved.
  // Verify passively with input and camera control already restored.
  const beginCheck=g.branch(g.and(g.not(retry),gt(origin,-1),g.not(eq(origin,requested))),
    g.sequence(num('CheckAge',0),num('MismatchAge',0),put('Seen',-1),flag('Checking',1)));
  const finishAmmo=g.sequence(g.emit('CloseRequest'),restore,beginCheck);
  // A denial before the first Q/E has no result to verify. Park the exact
  // request without retaining any menu, mouse or player input ownership.
  // A pre-open wait costs no attempts. An interrupted opening costs one.
  const park=g.sequence(num('ReadyAge',0),flag('Queued',1));
  const deferOpening=g.sequence(abort,g.branch(g.and(g.not(retry),mayWait),
    g.sequence(flag('Retry',1),park)));
  const partial=g.branch(gt(steps,0),g.sequence(abort,beginCheck),
    g.branch(g.or(g.not(get(21)),g.not(hasData)),deferOpening,abort));
  // The controller can revoke m_AllowOpen while a slot change is in flight.
  // Close promptly. A still-visible bow HUD may verify a submitted step later.
  const interruptedClose=g.branch(g.and(pending,canKeep,g.not(get(21))),
    g.sequence(g.branch(inFlight,put('InterruptedFrom',getV('Prev'))),partial),abort);
  const cancel=g.sequence(cancelCheck,g.branch(active,abort,102));
  g.edit(108,'"Next":102','"Next":'+cancel);
  // m_ShouldBeVisible can remain true after CloseRequest. Don't let a
  // late HUD callback run vanilla's 44 -> 307 -> 46 weapon selection path.
  const nativeClose=g.branch(active,g.branch(g.not(closing),interruptedClose),g.branch(g.not(ownsWheel),44));
  g.edit(110,'"True":44','"True":'+nativeClose);
  // While the overlay owns this wheel, only the transaction may advance it.
  // The unmodified 3 wheel still sends ordinary Q/E through nodes 123/124.
  for(const [input,emit] of [[121,123],[122,124]])
    g.edit(input,'"Next":'+emit,'"Next":'+g.branch(g.not(active),emit));
  const currentIcon=g.read('String',rightField('m_AmmoIcon'),'');
  // wpn_selector_wpn_symbol_pc.gui, nodes 1/3/15/18: the bow's single
  // number is m_CurrAmmo. Its second counter m_TotalAmmo can be -1.
  const liveQty=g.read('Int',rightField('m_CurrAmmo'),-1);
  const reserveQty=g.read('Int',rightField('m_TotalAmmo'),-1);
  const currentQty=choose(gt(liveQty,-1),liveQty,reserveQty,'Int');
  const ids=arrows.map((_,i)=>getV('Idx'+i)),qty=arrows.map((_,i)=>getV('Qty'+i));
  const cache=arrows.map((_,i)=>getV('Cache'+i));
  const clearRows=g.sequence(flag('Found',0),put('Named',-1),put('Marked',-1),put('AtIndex',-1),put('NamedRow',-1),
    ...arrows.map((_,i)=>g.sequence(put('Idx'+i,-1),put('Qty'+i,0))));
  const saveCounts=g.sequence(...arrows.map((_,i)=>put('Cache'+i,qty[i])));
  // Keep the live HUD separate from the highlighted native row.
  const readHUD=g.sequence(put('Observed',-1),byIcon(currentIcon,i=>g.sequence(put('Observed',i),put('Equipped',i),
    g.branch(gt(currentQty,-1),put('Cache'+i,currentQty)))));
  // The regular 3 menu takes precedence over a held preview.
  const vanillaInput=g.sequence(g.branch(ref(41),cancelCheck),g.branch(g.and(active,g.not(pending),ref(41)),restore),
    g.branch(g.and(g.not(active),ref(41)),flag('OwnsWheel',0)),230);
  g.edit(40,'"Next":230','"Next":'+vanillaInput);
  const current=getV('Equipped');
  const renderQty=g.sequence(...arrows.map((_,i)=>g.sequence(
    txt('item'+i+'/qty',choose(lt(cache[i],0),'-',toString(cache[i]),'String')),
    alpha('item'+i+'/icon',choose(eq(cache[i],0),0.38,1)),
    alpha('ring/tint'+i,choose(eq(cache[i],0),0.52,1)),
    vis('equipped'+i,eq(current,i)))));
  const clear=g.sequence(flag('Closing',0),flag('HasData',0),flag('Tried',0),
    num('X',0),num('Y',0),put('Target',-1),put('Equipped',-1),put('Prev',-1),put('Selected',-1),
    put('Steps',0),put('Rows',0),flag('Moved',0),flag('Pointer',0),
    flag('Polled',0),put('Candidate',-1),put('First',-1),put('Requested',-1),flag('Forward',0),
    flag('Scrolled',0),flag('PressedZ',0),...(publicBuild?[]:[put('Signals',0),txt('signal','')]),
    num('EventX',0),num('EventY',0),num('PointX',0),num('PointY',0),
    ...arrows.map((_,i)=>vis('hot'+i,0)),txt('name','&MInv_SwitchAmmo&'),txt('amount',''));
  const listening=g.and(active,b('Showing'),g.not(pending),g.not(closing),held);
  const join=(x,y)=>ref(g.node('AppendString',{Value1:val(x),Value2:val(y)}),'Result','');
  const cursorStatus=publicBuild?null:choose(pcEnabled,'C+ ','C- ','String');
  const decimal=x=>ref(g.node('FloatToString',{Value:x,Format:val('%.1f')}),'Result','');
  const mark=source=>publicBuild?null:g.sequence(put('Signals',plus(getV('Signals'))),
    txt('signal',join(source,join(toString(getV('Signals')),join('   ',join(decimal(mx),join(' / ',decimal(my))))))));
  // Same cursor pipeline as the native cursor symbols. Work in the panel's
  // 680x680 coordinate system, independent of resolution and HUD scaling.
  const motion=g.node('OnMouseMove',{field_path:ui('','gui::IMouseReceiverComponent')});
  const panelPtr=g.node('GetElementPtr',{field_path:panel.uuid+';quiver;1'});
  const local=g.node('MapScreenToElementLocal',{ScreenPos:ref(motion,'CursorScreenPos','0.000000 0.000000'),
    Element:ref(panelPtr,'ElementPtr','')});
  const pos=g.node('Vec3DecomposeToFloat',{Value:ref(local,'LocalPos','0.000000 0.000000 0.000000')});
  const lx=ref(pos,'x'),ly=ref(pos,'y'),px=add(lx,-340),py=add(ly,-340);
  const radius2=(x,y)=>add(mul(x,x),mul(y,y));
  const outsideCentre=g.cmp(radius2(px,py),'Greater',0.5625,'Float');
  // In relative-input mode a locked cursor may just report the centre (or
  // an uninitialised local position). Leave those events to the axis path.
  const usable=g.and(g.cmp(radius2(lx,ly),'Greater',0,'Float'),
    g.cmp(radius2(px,py),'Less',4000000,'Float'));
  // Vanilla populates m_AmmoSwitch only for a focused bow. Match the equipped
  // part by its slot, not the position in the vector. The HUD has already
  // identified the active crosshair as Bow. Never write into inventory data.
  const ifBowPart=(ptr,yes,no)=>{
    const cast=g.node('CastTo',{InputPtr:ptr,ptr_class:'GuiQuickSelectPartWeapons'});
    const weapon=decompose(ref(cast,'OutputPtr',''),'GuiQuickSelectPartWeapons');
    const info=ref(weapon,'m_ItemInfo','');
    const details=decompose(info,'GuiInventoryItemData');
    const check=ref(g.node('CompareEnum',{wc_spec_type:[{wc_id:0,wc_type_vec:'Enum',wc_type_nvec:'Unknown',wc_subtype:'EGuiWeaponType'}],
      Comparator:val('Equal'),Value:ref(details,'m_WeaponType','UnknownWpn'),'Other Value':val('Bow')}));
    return g.link(cast,{Success:g.branch(nonnull(info),g.branch(check,yes,no),no),...(no?{Failed:no}:{})});
  };
  const anchorParts=[];
  for(let i=0;i<4;i++){
    const ptr=at('GuiQuickSelectPartElement',ref(47,'Value',''),i);
    const part=decompose(ptr,'GuiQuickSelectPartElement');
    const match=g.and(eq(ref(part,'m_SlotIndex',-1),bowSlot),g.not(ref(part,'m_IsLocked')));
    const pin=g.sequence(flag('Tried',1),
      g.write('RawPtr',data('m_FocusedElem'),ptr,{ptr_class:'GuiQuickSelectPartElement'}),
      g.write('Int',data('m_FocusedElemIndex'),equipped));
    anchorParts.push(g.branch(g.and(g.not(b('Tried')),gt(ref(49,'Size'),i)),
      g.branch(nonnull(ptr),g.branch(match,ifBowPart(ptr,pin)))));
  }
  const anchor=g.sequence(flag('Tried',0),flag('HasData',0),...anchorParts);
  // Derive direction from a capped virtual cursor. The sector under the pointer
  // remains the same regardless of item count and of native ordering.
  const dist=g.unary('Vec2Length',ref(g.node('FloatToVec2',{x:mx,y:my}),'Result','0.000000 0.000000'));
  const cap=g.branch(g.cmp(dist,'Greater',36,'Float'),g.sequence(num('Scale',g.op('DivideFloat',dist,36,{AllowZeroDivision:val(0)})),
    num('X',g.op('DivideFloat',mx,fl('Scale'),{AllowZeroDivision:val(0)})),
    num('Y',g.op('DivideFloat',my,fl('Scale'),{AllowZeroDivision:val(0)}))));
  // Split each half of the wheel at its three actual angular boundaries.
  // There is exactly one write to Target. No running maximum shared between
  // branches, and no recalculation on a neutral sample or on a HUD repaint.
  const width=g.unary('AbsFloat',mx);
  const above=i=>g.cmp(my,'Less',mul(width,f(-1/Math.tan(i*Math.PI/N))),'Float');
  const side=i=>g.branch(g.cmp(mx,'Less',0,'Float'),put('Target',N-i),put('Target',i));
  const aim=g.sequence(cap,flag('Moved',g.cmp(radius2(mx,my),'Greater',0.000001,'Float')),
    g.branch(b('Moved'),g.branch(above(1),put('Target',0),g.branch(above(3),side(1),g.branch(above(5),side(2),side(3)))),put('Target',current)));
  // The seven stock Bullet_Arrow entries share MaxAmmoCount(60). Neither
  // the HUD's reserve count nor the pickup's stack size is the bow limit.
  const centerCount=count=>join(choose(lt(count,0),'-',toString(count),'String'),' / 60');
  const draw=g.sequence(
    ...arrows.map((_,i)=>g.sequence(vis('hot'+i,eq(target,i)),
      alpha('item'+i+'/icon',choose(eq(target,i),1,choose(eq(cache[i],0),0.38,0.84))))),
    switchOn('Int',target,arrows.map(([,name],i)=>[i,g.sequence(txt('name',name),
      txt('amount',centerCount(cache[i])))]),
      g.sequence(txt('name','&MInv_SwitchAmmo&'),txt('amount',''))));
  // Repaint in the event itself. A keyboard or scroll choice is a real slot,
  // not a simulated pointer and therefore cannot be reset by a zero delta.
  const resetInput=g.sequence(flag('Pointer',0),num('EventX',0),num('EventY',0));
  const direct=arrows.map((_,i)=>{
    const [x,y]=unit(i);
    return g.sequence(resetInput,flag('Moved',1),put('Target',i),num('X',x*28),num('Y',y*28),draw);
  });
  const cycle=dir=>switchOn('Int',target,arrows.map((_,i)=>[i,direct[(i+N+dir)%N]]),direct[0]);
  const prevSlot=cycle(-1),nextSlot=cycle(1);
  const scroll=n=>g.branch(g.not(b('Scrolled')),g.sequence(flag('Scrolled',1),n,mark('Z ')));
  // The same GUI mouse axes arrive as buffered events (E) or polled
  // values (G). Both are positive left/up. The wheel is positive right/down.
  const screenDelta=value=>g.unary('NegateFloat',value);
  const relative=axis=>num('Event'+axis,add(fl('Event'+axis),screenDelta(fl('Delta'))));
  const dispatch=switchOn('Int',getV('Command'),[
    [1,relative('X')],[2,relative('Y')],[3,scroll(prevSlot)],[4,scroll(nextSlot)],
    [5,scroll(g.branch(g.cmp(fl('Delta'),'Greater',0,'Float'),prevSlot,nextSlot))],
    ...direct.map((node,i)=>[i+6,g.sequence(node,mark('K '))])]);
  g.node('OnFieldChanged',{field_path:g.v('qPulse'),Next:g.branch(listening,dispatch)});
  // A locked FPS cursor may report a second event at the centre for every
  // physical mouse move. It must not erase the last real point.
  g.link(motion,{Next:g.branch(listening,g.branch(g.and(usable,outsideCentre),
    g.sequence(flag('Pointer',1),num('PointX',px),num('PointY',py)),
    publicBuild?null:g.branch(g.not(b('Moved')),mark('C '))))});
  for(let i=0;i<N;i++)g.node('OnMouseEnter',{field_path:ui('item'+i,'gui::IMouseReceiverComponent'),
    Next:g.branch(listening,g.sequence(direct[i],mark('H ')))});
  // Same per-frame action-state getter as celebration_bigmsg_stub_pc.gui
  // #56. Use the four unblocked HUD directions of the stock 3 wheel first,
  // then GUI axes, then buffered events. Consume exactly one source per frame.
  const axis=(positive,negative)=>g.op('SubtractFloat',state('_ACTION_SELECT_PRIMARY'+positive),state('_ACTION_SELECT_PRIMARY'+negative));
  const hx=axis(2,4),hy=axis(3,1),gx=screenDelta(state(axisX)),gy=screenDelta(state(axisY));
  const signal=(x,y)=>g.cmp(radius2(x,y),'Greater',0,'Float');
  const applyMotion=(source,x,y,absolute=false)=>g.sequence(
    num('X',absolute?x:add(mx,x)),num('Y',absolute?y:add(my,y)),aim,mark(source+' '));
  const events=g.branch(b('Pointer'),applyMotion('M',fl('PointX'),fl('PointY'),true),
    g.branch(signal(fl('EventX'),fl('EventY')),applyMotion('E',fl('EventX'),fl('EventY'))));
  const polled=(source,x,y)=>g.sequence(flag('Polled',1),applyMotion(source,x,y));
  const poll=g.branch(signal(hx,hy),polled('P',hx,hy),
    g.branch(signal(gx,gy),polled('G',gx,gy),events));
  const z=state('_ACTION_GUI_MOUSE_WHEEL');
  const zUp=g.or(g.cmp(z,'Greater',0,'Float'),g.cmp(state('_ACTION_MULTILOOT_PREV'),'Greater',0,'Float'));
  const zDown=g.or(g.cmp(z,'Less',0,'Float'),g.cmp(state('_ACTION_MULTILOOT_NEXT'),'Greater',0,'Float'));
  const pollWheel=g.branch(g.or(zUp,zDown),g.sequence(g.branch(g.not(b('PressedZ')),scroll(g.branch(zUp,prevSlot,nextSlot))),
    flag('PressedZ',1)),flag('PressedZ',0));
  const flush=g.sequence(pollWheel,g.branch(g.not(b('Scrolled')),poll),resetInput,flag('Scrolled',0));
  const resolveTarget=switchOn('Int',requested,arrows.map((_,i)=>
    [i,g.sequence(put('Goal',ids[i]),put('Stock',qty[i]))]),abort);
  // quick_select_ammo_switch_pc.gui #1/5/7 displays m_SelectedAmmoName.
  // Its numeric index only scrolls the strip. A wrap or a re-centred strip
  // can change the name without changing the index, and vice versa.
  const selected=getV('Selected'),prev=getV('Prev');
  const named=getV('Named'),marked=getV('Marked'),atIndex=getV('AtIndex'),namedRow=getV('NamedRow');
  const nativeName=g.read('String',g.v('qNativeName'),'');
  const lower=value=>ref(g.node('StrToLower',{Value:value}),'Result','');
  const sameText=(a,b)=>g.cmp(a,'Equal',b,'String');
  const translated=key=>ref(g.node('WStringToUtf8',{
    Value:ref(g.node('LocalizedGet',{Value:val(key)}),'Result','')}),'Result','');
  const keys=arrows.map(([,key])=>key).concat('&Ammo_Arrow_DeepFreeze_N&');
  const namesByKey=keys.flatMap((key,i)=>[key,key.replace('Ammo_','Bullet_')].map(k=>[k.toLowerCase(),put('Named',i)]));
  const matchName=g.branch(g.unary('StringNotEmpty',nativeName),
    switchOn('String',nativeName,namesByKey,g.sequence(keys.map((key,i)=>
      g.branch(sameText(nativeName,lower(translated(key))),put('Named',i))))));
  // Prefer identity over list position. The marked icon is the second
  // source used by the stock UI (#48 in quick_select_ammo_icon_pc.gui).
  const identify=g.branch(gt(named,-1),put('Choice',named),
    g.branch(gt(marked,-1),put('Choice',marked),put('Choice',atIndex)));
  const rowOfChoice=choose(gt(namedRow,-1),namedRow,selected,'Int');
  const next=g.emit('ChangeSlot',{m_Next:val(1)}),back=g.emit('ChangeSlot',{m_Next:val(0)});
  // Q/E wraps. Compare the direct distance against the route across the
  // ends, using the live list (including any unlisted entries), not HUD order.
  // On padded strips the closest copy normally already represents that route.
  const gap=g.unary('AbsInt',g.op('SubtractInt',goal,rowOfChoice));
  const across=gt(plus(gap,gap),getV('Rows'));
  const forward=g.or(g.and(across,lt(goal,rowOfChoice)),g.and(g.not(across),gt(goal,rowOfChoice)));
  // If the menu is revoked mid-step, its next row may land after CloseRequest
  // while the HUD still shows the source. Remember only an adjacent known row
  // from this live strip. Never infer an arrow from the order of the HUD icons.
  const lastRow=plus(getV('Rows'),-1);
  const adjacent=choose(b('Forward'),choose(eq(rowOfChoice,lastRow),0,plus(rowOfChoice),'Int'),
    choose(eq(rowOfChoice,0),lastRow,plus(rowOfChoice,-1),'Int'),'Int');
  const rememberStep=g.sequence(put('ExpectedStep',-1),...ids.map((idx,i)=>
    g.branch(g.and(eq(idx,adjacent),gt(qty[i],0)),put('ExpectedStep',i))));
  const step=g.sequence(g.branch(eq(steps,0),g.sequence(put('First',choice),flag('Forward',forward))),rememberStep,
    put('Prev',choice),put('Candidate',-1),put('Steps',plus(steps)),num('SinceStep',0),flag('InFlight',1),
    g.branch(b('Forward'),next,back));
  const validRow=g.and(gt(selected,-1),lt(selected,getV('Rows')));
  const hasSelection=g.and(gt(choice,-1),g.or(gt(named,-1),gt(marked,-1),validRow));
  // A soft deadline stops new commands. An already sent event is allowed
  // its own response window, even if the overall budget runs out first.
  const canStep=g.and(before('Elapsed',1.65),withinBudget);
  const completedLoop=g.or(gt(steps,N),g.and(gt(steps,1),eq(choice,getV('First'))));
  const advance=g.branch(g.not(eq(choice,prev)),g.branch(completedLoop,abort,g.branch(canStep,step,partial)));
  // A matching row somewhere in the list does not prove selection.
  // While the name and the visible/marked icon disagree, send no event.
  const aligned=g.or(eq(marked,choice),g.and(lt(marked,0),eq(atIndex,choice)));
  // A pair of matching samples can span just a few milliseconds at high FPS.
  // Require both controller agreement and real time since the last command.
  // A slow native response already consumes the interval.
  const ready=g.or(g.not(inFlight),g.not(before('SinceStep',0.040)));
  const finalReady=g.or(g.not(inFlight),g.not(before('SinceStep',0.060)));
  const applyChoice=g.branch(eq(choice,requested),g.branch(finalReady,accept),g.branch(ready,advance));
  // A different row is acceptable ONLY for the specific step interrupted
  // by m_AllowOpen. Require the exact source, expected destination and both
  // native selection signals. All other stale strips remain ineligible.
  const landed=g.and(eq(origin,getV('InterruptedFrom')),eq(choice,getV('ExpectedStep')),
    eq(named,choice),g.or(eq(marked,choice),eq(atIndex,choice)));
  const retryStart=g.branch(eq(choice,requested),g.branch(g.not(before('Elapsed',0.10)),abort),
    g.branch(g.and(g.or(eq(choice,origin),landed),g.not(before('Elapsed',0.050))),advance));
  const stable=g.branch(aligned,g.branch(g.and(retry,eq(steps,0)),retryStart,applyChoice));
  // The target can appear one or two updates after the first populated row.
  // Give an incomplete first sample a short grace period, never step on zero.
  const waitRow=g.branch(g.and(eq(steps,0),before('Elapsed',0.12)),put('Candidate',-1),abort);
  const commit=g.branch(g.and(b('Moved'),hasData,same),
    g.branch(g.and(gt(stock,0),gt(goal,-1)),
      g.branch(hasSelection,g.branch(eq(candidate,choice),stable,put('Candidate',choice)),put('Candidate',-1)),waitRow),abort);
  // A passive sample can update the display cache. Only a fresh, validated
  // controller sample after key-up may drive a change. Never keep raw pointers.
  const sample=g.branch(b('Found'),g.sequence(saveCounts,
    g.branch(pending,g.sequence(flag('HasData',1),identify,resolveTarget,commit))),put('Candidate',-1));
  const distance=idx=>g.unary('AbsInt',g.op('SubtractInt',idx,selected));
  const nearer=(idx,i)=>g.or(lt(idx,0),lt(distance(i),distance(idx)));
  const scanType=getV('ScanType');
  const readList=(items,sel,name)=>{
    const size=ref(g.node('VectorGetSize',{wc_spec_type:spec('GuiInventoryItemData'),Vector:items}),'Size');
    const loop=g.node('For',{FromIndex:val(0),ToIndex:size});
    const i=ref(loop,'Current Index');
    const ptr=at('GuiInventoryItemData',items,i), item=decompose(ptr,'GuiInventoryItemData');
    const icon=ref(item,'m_IconTexture',''),amount=ref(item,'m_ItemCount');
    // Keep the nearest copy of each icon if the strip has padding for wrap.
    // Unknown rows (including Deep Freeze) can be passed but never selected.
    const collect=byIcon(icon,j=>g.sequence(flag('Found',1),put('ScanType',j),
      g.branch(nearer(ids[j],i),g.sequence(put('Idx'+j,i),put('Qty'+j,amount)))));
    const fromItem=g.and(g.unary('StringNotEmpty',nativeName),
      sameText(nativeName,lower(ref(item,'m_ItemName',''))));
    const inspect=g.sequence(g.branch(eq(i,selected),put('AtIndex',scanType)),
      g.branch(ref(item,'m_IsEquipped'),put('Marked',scanType)),
      g.branch(g.and(fromItem,lt(named,0)),put('Named',scanType)),
      g.branch(g.and(eq(scanType,named),nearer(namedRow,i)),put('NamedRow',i)));
    g.link(loop,{Loop:g.branch(lt(i,size),g.branch(nonnull(ptr),
      g.sequence(put('ScanType',N),collect,g.branch(pending,inspect))))});
    const refresh=g.sequence(put('Rows',size),put('Selected',sel),clearRows,
      g.branch(pending,g.sequence(put('NativeName',lower(name),'String'),matchName)),loop,sample);
    return {size,refresh};
  };
  // An inherited data context can expose the controller through a typed getter
  // or through the root object. Use the same class and field paths as stock.
  const ammoPtr=g.read('RawPtr',{type:'DataContext',class:'GuiQuickSelectWeapons',field:'m_AmmoSwitch'},'',
    {ptr_class:'GuiAmmoSwitchController'});
  const ammo=decompose(ammoPtr,'GuiAmmoSwitchController');
  const main=readList(ref(ammo,'m_AmmoItems',''),ref(ammo,'m_SelectedIndex',-1),ref(ammo,'m_SelectedAmmoName',''));
  const nested=name=>({type:'DataContext',class:'GuiQuickSelectWeapons',datasource_path:'m_AmmoSwitch',field:name});
  const secondary=readList(g.read('RawPtrVector',nested('m_AmmoItems'),'',{ptr_class:'GuiInventoryItemData'}),
    g.read('Int',nested('m_SelectedIndex'),-1),g.read('String',nested('m_SelectedAmmoName'),''));
  const useList=(list,otherwise)=>g.branch(g.and(gt(list.size,0),lt(list.size,33)),list.refresh,otherwise);
  const missing=g.sequence(flag('HasData',0),put('Candidate',-1));
  const castWheel=g.node('CastTo',{InputPtr:ref(37,'Value',''),ptr_class:'GuiQuickSelectWeapons'});
  const typedRoot=decompose(ref(castWheel,'OutputPtr',''),'GuiQuickSelectWeapons');
  const viaRoot=ref(typedRoot,'m_AmmoSwitch','');
  const nestedCtl=decompose(viaRoot,'GuiAmmoSwitchController');
  const inherited=readList(ref(nestedCtl,'m_AmmoItems',''),ref(nestedCtl,'m_SelectedIndex',-1),ref(nestedCtl,'m_SelectedAmmoName',''));
  g.link(castWheel,{Success:g.branch(nonnull(viaRoot),useList(inherited,missing),missing),Failed:missing});
  const read=g.branch(nonnull(ammoPtr),useList(main,useList(secondary,missing)),castWheel);
  // Fill a missing slot once the native wheel has populated it.
  // Revalidate the actual item even when the two numeric indexes agree.
  const refocus=g.branch(gt(steps,0),partial,g.sequence(missing,anchor));
  const focusedPart=decompose(nativeFocus,'GuiQuickSelectPartElement');
  const inspectFocus=g.branch(g.and(eq(ref(focusedPart,'m_SlotIndex',-1),bowSlot),g.not(ref(focusedPart,'m_IsLocked'))),
    ifBowPart(nativeFocus,read,abort),refocus);
  const focus=g.branch(validSlot,g.sequence(g.branch(lt(bowSlot,0),put('BowSlot',equipped)),
    g.branch(eq(equipped,bowSlot),g.branch(same,inspectFocus,refocus),abort)),missing);
  // The held gesture is HUD-only. Do not write to the controller, arrange
  // focus, or ask it to open before key-up, even if stock data is available.
  const preview=g.sequence(readHUD,g.branch(g.not(b('Moved')),put('Target',current)),renderQty,draw);
  // Use the real GUI timer so a tap has no one-frame flash or mouse capture.
  const timer=g.node('StartTimer',{Duration:val(f(holdSeconds)),TickInterval:val('0.000000'),Loop:val(0),StopPrevious:val(1)});
  const start=g.sequence(flag('Retry',0),flag('Active',1),flag('Showing',0),flag('WaitCancel',0),timer);
  const eligible=g.and(bowHUD,g.not(get(111)),g.not(ref(41)));
  const aiming=g.and(active,g.not(pending),g.not(closing));
  const show=g.sequence(clear,flag('WaitCancel',0),lockDraw,enableCursor,flag('Showing',1),read,preview,
    put('Origin',observed),put('BowSlot',choose(validSlot,equipped,-1,'Int')),put('BowIcon',weaponIcon,'String'),
    publicBuild?null:txt('signal',join(cursorStatus,'0')),vis('',1));
  // Drawing can temporarily make m_AllowOpen false. Still time the hold,
  // then allow a short recovery after cancellation, without forcing a menu.
  const waitCancel=g.sequence(flag('WaitCancel',1),num('Elapsed',0));
  g.node('OnTimerFinished',{Timer:ref(timer,'Timer',''),Next:g.branch(
    g.and(aiming,held,eligible,g.not(b('Showing'))),g.branch(get(21),show,waitCancel))});
  const openNative=g.sequence(put('Steps',0),put('Prev',-1),put('First',-1),put('Candidate',-1),
    num('Elapsed',0),num('SinceStep',0),flag('InFlight',0),flag('OwnsWheel',1),guard(1),
    vis('',0),flag('Showing',0),flag('Pending',1),releaseCursor,flag('HasData',0),noEffects,230);
  // A previous HUD update may arrive during the next hold. Snapshot the new
  // starting icon at release, retaining the exact gesture the player saw.
  const request=g.sequence(put('Requested',target),num('RequestAge',0),put('InterruptedFrom',-1),
    g.branch(gt(observed,-1),put('Origin',observed)),g.branch(validSlot,put('BowSlot',equipped)),
    g.branch(g.and(bow,get(21),g.or(lt(origin,0),gt(observed,-1))),openNative,g.sequence(restore,park)));
  // A raw event can trail its polled counterpart. At key-up keep the exact
  // displayed sector if polling ran, otherwise flush a last fast flick.
  const chooseArrow=g.sequence(readHUD,g.branch(g.not(b('Polled')),events),
    g.branch(g.and(canKeep,g.not(get(111)),b('Moved'),gt(target,-1),g.not(eq(target,current))),request,restore));
  // A release before the overlay appears only disarms the hold timer.
  // Never flush input or submit an old target on a tap.
  const release=g.branch(g.and(b('Showing'),g.not(b('Interrupted'))),chooseArrow,restore);
  // If the game publishes ammo later, read it passively. An update to the
  // inventory may repaint the ring, but cannot open the stock wheel.
  g.node('OnFieldChanged',{field_path:data('m_ShowAmmoSwitch'),
    Next:g.branch(g.and(aiming,b('Showing'),held,get(134)),g.sequence(read,preview))});
  const canArm=g.and(eligible,g.or(get(21),mouseDown));
  g.node('OnFieldChanged',{field_path:g.v('qHeld'),Next:g.branch(held,
    g.sequence(cancelCheck,g.branch(g.and(g.not(active),canArm),start)),g.branch(aiming,release))});
  // The controller can be slow or decline to open. Bound the full transaction,
  // including focus retries and waiting for the inventory, from key-up.
  const validTime=g.or(g.and(g.not(inFlight),withinBudget,before('Elapsed',0.65)),
    g.and(inFlight,before('SinceStep',0.55)));
  const readWhenOpen=g.branch(validTime,g.branch(get(111),focus,missing),partial);
  const checkRetryStart=g.sequence(readHUD,
    g.branch(g.and(eq(observed,origin),g.not(freshDraw),g.not(held),g.not(ref(41))),readWhenOpen,abort));
  const complete=g.sequence(advanceTime('Elapsed'),advanceTime('SinceStep'),
    g.branch(g.and(ref(303),g.not(b('Interrupted')),compatible,g.or(g.not(retry),bow)),
      g.branch(g.and(retry,eq(steps,0)),checkRetryStart,readWhenOpen),interruptedClose));
  const refresh=g.sequence(flush,preview);
  const awaitReady=g.branch(b('WaitCancel'),g.branch(get(21),show,
    g.sequence(advanceTime('Elapsed'),g.branch(g.not(before('Elapsed',0.35)),restore))));
  const update=g.branch(closing,finishAmmo,
    g.branch(pending,complete,g.branch(g.and(held,eligible),
      g.branch(b('Showing'),refresh,awaitReady),restore)));
  // Also prime counts while the player uses the stock wheel on 3. Check the
  // controller type first because four instances share this GUI definition.
  const stockSample=g.branch(ownsWheel,g.branch(g.not(get(111)),flag('OwnsWheel',0)),
    g.branch(g.and(get(111),get(134)),castWheel));
  // The HUD-only preview can outlive a short m_AllowOpen drop. After key-up,
  // wait for 75 ms of continuous availability before resuming a parked request.
  // Do not change arrows after another deliberate selection or weapon change.
  const idleMenu=g.and(bow,get(21),g.not(get(111)));
  const resetReady=num('ReadyAge',0);
  const resume=g.sequence(cancelCheck,put('Origin',observed),flag('Active',1),openNative);
  const readyQueue=g.sequence(advanceTime('ReadyAge'),
    g.branch(g.not(before('ReadyAge',0.075)),resume));
  const drain=g.branch(mayWait,g.branch(idleMenu,g.sequence(readHUD,
    g.branch(lt(observed,0),resetReady,
      g.branch(g.or(eq(observed,requested),g.and(gt(origin,-1),g.not(eq(origin,observed)))),
        cancelCheck,readyQueue))),resetReady),cancelCheck);
  // An unchanged icon may mean either HUD lag or a dropped command. Give the
  // original icon longer than an intermediate type, then allow one recheck.
  // Retry never schedules another retry. All input is live during this wait.
  const seen=getV('Seen');
  const correct=g.sequence(cancelCheck,flag('Retry',1),put('Origin',observed),flag('Active',1),openNative);
  const due=choose(eq(observed,origin),0.50,0.24);
  const settle=g.branch(eq(observed,seen),
    g.sequence(advanceTime('MismatchAge'),
      g.branch(g.not(before('MismatchAge',0.085)),
        g.branch(eq(observed,requested),cancelCheck,g.branch(g.not(before('CheckAge',due)),correct)))),
    g.sequence(put('Seen',observed),num('MismatchAge',0)));
  const verify=g.sequence(advanceTime('CheckAge'),g.branch(mayWait,
    g.branch(idleMenu,g.sequence(readHUD,g.branch(gt(observed,-1),settle,put('Seen',-1))),put('Seen',-1)),
    cancelCheck));
  g.link(frame,{Next:g.sequence(g.branch(g.or(pending,checking,queued),advanceTime('RequestAge')),
    g.branch(active,update,g.sequence(stockSample,g.branch(queued,drain,g.branch(checking,verify)))),unlockIfDone)});
  g.finish();
}
