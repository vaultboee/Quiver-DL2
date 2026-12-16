'use strict';
// Minimal test double for the UI node types used by the patch. It executes the
// generated graph JSON. Only the engine's controller and rendering are simulated.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const publicBuild=process.env.QUIVER_RELEASE!=='0';
const modDir=publicBuild?'public-mod':'mod';
const load=(name,dir=modDir)=>JSON.parse(fs.readFileSync(path.resolve(__dirname,dir,'gui/hud_pc/quick_select_'+name+'_pc.gui'),'utf8'));
const nodes=j=>Object.fromEntries(j.components.find(c=>c.class==='gui::ILogicComponent').data.find(d=>d.nodes).nodes.map(n=>[n.id,n]));
const wheel=load('wheel'),group=load('group'), W=nodes(wheel),G=nodes(group);
const hotkey=process.env.QUIVER_KEY||'4';
const kb=fs.readFileSync(path.join(__dirname,modDir,'scripts/inputs/inputs_gui.scr'),'utf8');
assert.equal(wheel.objects[0].objects.some(o=>o.Id==='signal'),!publicBuild);
if(publicBuild)assert.doesNotMatch(JSON.stringify(wheel),/quiver\/signal|qSignals|"C[+-] "/);
const guiOriginal=fs.readFileSync(path.join(__dirname,'original/scripts/inputs/inputs_gui.scr'),'utf8');
const strip=s=>s.split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&!x.startsWith('//'));
const previous=new Set(strip(guiOriginal));
const additions=strip(kb).filter(k=>!previous.has(k));
assert.equal(additions.length,12);
const cancelBinding=additions[11].match(/^AddAction\(_ACTION_CANCEL_ARROW, EInputTarget_Player, EInputDevice_Keyboard, false, EKey__(\w+), false, false\) \{ HoldTime\(([\d.]+)\); \}$/);
assert.ok(cancelBinding,'Use the dedicated cancel action, without simulating a V keystroke');
assert.equal(cancelBinding[1],hotkey);
assert.equal(additions.filter(x=>x.includes('EInputTarget_Player')).length,1);
for(let i=1;i<=7;i++)assert.ok(additions[i+2].includes('EKey__NUMPAD'+i+','));
assert.equal(additions[10],additions[5].replace('EKey__NUMPAD3,','EKey__5,'));
assert.ok(additions[1].includes('EKey__MOUSE_WHEEL_UP'));
assert.ok(additions[2].includes('EKey__MOUSE_WHEEL_DN'));
assert.ok(!additions.some(s=>s.includes('EMouse__AXIS')));
assert.deepEqual(strip(kb).filter(k=>previous.has(k)),strip(guiOriginal));
assert.ok(additions[0].includes('EKey__'+hotkey+',')&&!additions[0].includes('HoldTime'));
assert.ok(!additions.some(k=>k.includes('EKey__R,')));
if(hotkey==='4'){
  assert.ok(!additions.some(k=>k.includes('EKey__Y,')));
  assert.ok(!JSON.stringify(wheel).includes('CYCLE_FIREARM_SHOOT_MODE'));
  const mask=group.objects.find(o=>o.Id==='quiverBow');
  assert.equal(mask.components[0].Visible,'0');
  assert.deepEqual(mask.objects.map(o=>o.components.at(-1).InputAction),
    ['_ACTION_CYCLE_FIREARM_SHOOT_MODE','_ACTION_GUI_CYCLE_FIREARM_SHOOT_MODE']);
}
const centerItems=wheel.objects[0].objects.filter(o=>o.components.some(c=>c.class==='gui::ITextComponent'));
assert.deepEqual(centerItems.map(o=>o.Id),publicBuild?['name','amount']:['name','amount','signal']);
assert.deepEqual(centerItems.slice(0,2).map(o=>+o.components[1].MarginTop),[-23,23]);
assert.ok(!wheel.objects[0].objects.some(o=>o.Id==='rule'||o.Id==='key'));
for(const name of ['group','wheel']){
  const j=load(name),orig=load(name,'original'),src=nodes(orig),out=nodes(j);
  for(const [id,n] of Object.entries(src)){
    if(name==='wheel'&&[10,24,40,108,110,121,122,300].includes(+id)) continue;
    assert.deepEqual(out[id],n,'Stock node changed '+id);
  }
  assert.deepEqual(j.objects.slice(name==='wheel'?3:hotkey==='4'?2:1),orig.objects);
  const registry=new Set();
  function walk(o){
    if(!o || typeof o!=='object')return;
    if(o.uuid){assert.ok(!registry.has(o.uuid),'UUID collision');registry.add(o.uuid)}
    for(const v of Object.values(o))walk(v);
  }
  walk(j);
  for(const n of Object.values(out).filter(n=>n.id>=401)){
    if(n.field_path?.element_uuid)assert.ok(registry.has(n.field_path.element_uuid));
    const stack=[n];
    while(stack.length){
      const e=stack.pop();
      if(e.src_node!=null) assert.ok(out[e.src_node]);
      stack.push(...Object.values(e).filter(x=>x&&typeof x==='object'));
    }
  }
}
const init=Object.fromEntries([group,wheel].flatMap(o=>o.components.find(c=>c.class==='gui::ILogicComponent').dyn_fields.filter(f=>f.name.startsWith('q')).map(f=>[f.name,f.type==='string'?f.value:+f.value])));
const handler=(graph,type,elem,field)=>Object.values(graph).find(n=>n.id>=401&&n.type==='CAction'+type&&
  (elem==null||n.field_path?.element===elem)&&(field==null||n.field_path?.field===field)).id;
const input=id=>handler(G,'OnInput','quiverKey/'+id);
const r=handler(G,'OnInput','quiverKey'),dx=input('dx'),dy=input('dy');
const motion=handler(W,'OnMouseMove','quiver');
const scroll=[input('prev'),input('next')],pulse=handler(W,'OnFieldChanged','.','qPulse');
const hold=handler(W,'OnFieldChanged','.','qHeld'),frame=handler(W,'OnFrame');
const timerEnd=handler(W,'OnTimerFinished'),timerStart=W[timerEnd].Timer.src_node;
assert.equal(W[timerStart].type,'CActionStartTimer');
assert.equal(W[timerStart].StopPrevious.value,'1');
assert.equal(W[timerStart].Duration.value,'0.180000');
assert.equal(Number(cancelBinding[2]),Number(W[timerStart].Duration.value));
let tests=0,frames=0;
const icons=['ammo_arrow','ammo_arrow_electricity','ammo_arrow_explosive','ammo_arrow_bleeding','ammo_arrow_poison','ammo_arrow_infecting','ammo_arrow_fire'];
const names=['','_Shock','_Explosive','_Bleeding','_Toxic','_Infecting','_Fire'].map(x=>'&Ammo_Arrow'+x+'_N&');
const keys=names.concat('&Ammo_Arrow_DeepFreeze_N&');
const translated=['Arrows','Shock Arrows','Exploding Arrows','Lacerating Arrows','Toxic Arrows','Infected Arrows','Fire Arrows','Deep Freeze Arrows'];
const panel=wheel.objects[0];
// Only the stock weapon wheel may submit a weapon selection.
assert.deepEqual(Object.values(W).filter(n=>n.msg_rtti==='QuickSelectSelectRequestEvt').map(n=>n.id),[46]);
assert.ok(!Object.values(G).some(n=>n.msg_rtti==='QuickSelectSelectRequestEvt'));
assert.equal(wheel.objects[1].Id,'quiverCommit');
assert.equal(wheel.objects[1].components[0].Visible,'0');
assert.deepEqual(wheel.objects[1].objects.map(o=>o.components.at(-1).InputAction),
  [1,2,3,4].map(i=>'_ACTION_SELECT_PRIMARY'+i).concat('_ACTION_GUI_MOUSE_X_AXIS','_ACTION_GUI_MOUSE_Y_AXIS'));
const drawLock=wheel.objects[2];
assert.equal(drawLock.Id,'quiverDrawLock');
assert.equal(drawLock.components[0].Visible,'0');
assert.deepEqual(drawLock.objects.map(o=>o.components.at(-1).InputAction),
  ['_ACTION_FIRE_WEAPON','_ACTION_ATTACK_TRIGGER_R','_ACTION_CHARGE_ATTACK']);
assert.ok(drawLock.objects.every(o=>o.components.at(-1).class==='gui::CInputActionBlockerComponent'));
assert.ok(!JSON.stringify(wheel).includes('"_ACTION_CANCEL_ARROW"'));
const drawLocked=h=>!!h.ui[drawLock.Id+'.Visible'];
assert.equal(panel.objects.filter(o=>/^item[0-6]$/.test(o.Id)).length,7);
assert.ok(!/CInputTargetBlockerComponent|_ACTION_(?:FORWARD|STRAFE|SPRINT|BACKWARD)|"Texture":"circle"/.test(JSON.stringify(panel)));
for (const texture of ['wheel_outer_bg','wheel_inner_bg','wheel_selected','line_circle_200px'])assert.ok(JSON.stringify(panel).includes('"Texture":"'+texture+'"'));
assert.ok(!JSON.stringify(panel).includes('wheel_focus'),'The native focus fill leaks outside its stroke');
assert.equal(panel.components.find(c=>c.class==='gui::IMouseReceiverComponent').TrackMouseOutside,'1');
for(const [id,axis] of [['dx','X'],['dy','Y']]){
  const action='_ACTION_GUI_MOUSE_'+axis+'_AXIS';
  const component=group.objects[0].objects.find(o=>o.Id===id).components.at(-1);
  assert.equal(component.SpecificAction,action);assert.equal(component.ReceiveHandledInputs,'1');
  assert.ok(!JSON.stringify(panel).includes('"InputAction":"'+action+'"'));
}
const ring=panel.objects.find(o=>o.Id==='ring');
assert.equal(ring.components.at(-1).MaskTexture,'circle_mask');
assert.equal(ring.objects.length,7);
assert.ok(!JSON.stringify(panel).includes('"Texture":"circle_mask"'),'A channel mask would render red as a visible image');
const rim=Number(ring.components[1].Width)/2;
assert.equal(rim,307);assert.equal(Number(ring.components[1].Height),rim*2);
// Check the actual nested GUI transforms, including the rotations after
// rounding to the game's six decimal places, against the selectable sector.
function insideLayer(o,[px,py]){
  const [props,layout]=o.components;
  const [,,z,w]=props.RenderRotation.split(' ').map(Number);
  const angle=2*Math.atan2(z,w),c=Math.cos(angle),s=Math.sin(angle);
  const x=px-Number(layout.MarginLeft),y=py-Number(layout.MarginTop);
  const u=c*x+s*y,v=-s*x+c*y;
  const a=2*u/Number(layout.Width),b=2*v/Number(layout.Height);
  return {point:[u,v],box:Math.abs(a)<=1&&Math.abs(b)<=1};
}
const expectedTints=['E1E5EAFF','FFF54AFF','FF352AFF','F04BCBFF','50F44AFF','2A781BFF','FF752FFF'];
for(const [i,tint] of ring.objects.entries()){
  const left=tint.objects[0],grain=left.objects.at(-1);
  const hover=panel.objects.find(o=>o.Id==='hot'+i);
  assert.deepEqual(hover.objects.map(o=>o.Id),['left','right','arc']);
  const arc=hover.objects[2],edge=arc.objects[0],stroke=edge.objects[0];
  assert.equal(edge.objects.length,1);
  assert.equal(stroke.components.at(-1).Texture,'line_circle_200px');
  assert.equal(stroke.components.at(-1).ImageColorMul,'F6F5EFFF');
  assert.equal(stroke.components.at(-1).BlendMode,undefined);
  const origin=insideLayer(edge,insideLayer(arc,[0,0]).point).point;
  const circle=stroke.components[1];
  assert.equal(+circle.Width,358);assert.equal(+circle.Height,358);
  assert.ok(Math.hypot(origin[0]-circle.MarginLeft,origin[1]-circle.MarginTop)<.001,'Off-centre stroke');
  assert.equal(tint.objects.length,1);assert.equal(left.objects.length,i===0?1:2);
  for(const clip of [tint,left,arc,edge]){
    const mask=clip.components.at(-1);
    assert.equal(mask.class,'gui::IMaskComponent');
    assert.equal(mask.MaskChildren,'1');assert.equal(mask.MaskTexture,'white');
  }
  assert.equal(tint.Id,'tint'+i);
  assert.equal(grain.Id,'grain');
  for(const layer of left.objects){
    assert.equal(layer.components.at(-1).Texture,'wheel_common');
    assert.equal(layer.components.at(-1).ImageColorMul,expectedTints[i]);
    assert.equal(layer.components.at(-1).BlendMode,layer===grain?undefined:'Additive');
    assert.equal(layer.components[0].RenderRotation,grain.components[0].RenderRotation);
    for (const k of ['Width','Height','MarginLeft','MarginTop'])assert.equal(layer.components[1][k],grain.components[1][k]);
  }
  for(const radius of [175,177,179])for(let n=-105;n<=105;n++){
    const angle=(2*i+n/100.01)*Math.PI/7;
    const right=insideLayer(arc,[radius*Math.sin(angle),-radius*Math.cos(angle)]);
    assert.equal(right.box&&insideLayer(edge,right.point).box, Math.abs(n)<=100,'Stroke crossed a selection boundary');
  }
  const scale=1.1*rim/325;
  const size=grain.components[1];
  assert.ok(Math.abs(+size.Width-180*scale)<1e-5&&Math.abs(+size.Height-360*scale)<1e-5);
  for(const radius of [0.70*rim,219,237,260,288,rim]){
    for(let n=-101;n<=101;n++){
      const a=(2*i+n/100.01)*Math.PI/7;
      const right=insideLayer(tint,[radius*Math.sin(a),-radius*Math.cos(a)]);
      const other=insideLayer(left,right.point);
      assert.equal(right.box&&other.box,Math.abs(n)<=100,'A radial edge cuts into its neighbor');
      if(Math.abs(n)<=100){
        const mapped=insideLayer(grain,other.point);
        assert.ok(mapped.box,'The rarity texture ends inside the native annulus');
        // Compare both image coordinates to the stock artwork at this
        // radius. A stretched texture or reversed offset breaks the arc.
        const delta=a-i*2*Math.PI/7;
        const [u,v]=mapped.point;
        assert.ok(Math.abs(u/scale-(242.594872-radius*Math.cos(delta)/scale))<0.002);
        assert.ok(Math.abs(v/scale-(1.740196-radius*Math.sin(delta)/scale))<0.002);
      }
    }
  }
  const center=insideLayer(left,insideLayer(tint,[0,0]).point).point;
  assert.ok(!insideLayer(grain,center).box);
}
icons.forEach((v,i)=>{
  const o=panel.objects.find(o=>o.Id==='item'+i);
  assert.equal(o.objects.find(q=>q.Id==='icon').components.at(-1).Texture,v);
  assert.equal(o.components[0].Visible,undefined);
  const l=o.components[1];
  assert.ok(Math.abs(+l.MarginLeft-237*Math.sin(i*Math.PI*2/7))<0.001);
  assert.ok(Math.abs(+l.MarginTop+237*Math.cos(i*Math.PI*2/7))<0.001);
});
const inputVal=v=>v.value!=='' && Number.isFinite(+v.value)?+v.value:v.value;
class Harness {
  constructor(counts,index,opts={}){
    this.items=counts.map((qty,i)=>({m_ItemCount:qty,m_ItemName:keys[opts.order?.[i]??i]??'',m_IconTexture:icons[opts.order?.[i]??i]??'ammo_arrow_deepfreeze'}));
    this.a={m_AmmoItems:this.items,m_SelectedIndex:index};
    Object.defineProperty(this.a,'m_SelectedAmmoName',{get:()=>this.nativeName??this.items[this.a.m_SelectedIndex]?.m_ItemName??''});
    for(const row of this.items)Object.defineProperty(row,'m_IsEquipped',{enumerable:true,
      get:()=>row===this.items[this.markedIndex??this.a.m_SelectedIndex]});
    this.equippedIcon=this.hudIcon=this.items[index]?.m_IconTexture??icons[0];
    this.actions={};this.delayed=[];this.frameNumber=0;this.closedAt=-1;
    const eq=opts.slot??2;
    this.weaponSlot=eq;this.weaponRequests=[];this.changedAmmo=false;
    this.parts=[0,1,2,3].map(i=>({m_SlotIndex:i,m_IsLocked:0,m_ItemInfo:{m_WeaponType:i===eq?'Bow':'Melee'}}));
    this.d={m_ShouldBeVisible:0,m_AllowOpen:1,m_FocusedElemIndex:opts.cold?-1:eq,m_EquippedElemIndex:eq,m_ShowAmmoSwitch:1,
      m_AmmoSwitch:opts.cold?null:this.a,m_FocusedElem:opts.cold?null:this.parts[eq],m_WheelParts:[this.parts[3],this.parts[2],this.parts[0],this.parts[1]]};
    this.loops={};this.animations=0;
    this.c={...init};this.ui={};this.out=[];this.steps=[];this.opts=opts;this.hud=1;this.bow=true;this.value={};this.base=0;
    this.g=W;this.writes=[];this.events=[];this.opens=0;this.ms=0;this.timeout=Infinity;
    this.cursorFlags={m_PcCursorEnabled:opts.pc??0,m_ShowPCCursor:opts.show??0};
  }
  read(p){
    if(p.type==='DataContext')return (p.datasource_path?this.d[p.datasource_path]:this.d)[p.field];
    if(p.type==='GameData'){
      if(p.class==='GuiCursorController')return this.cursorFlags[p.field];
      if(p.field==='m_CrosshairType')return this.reticle??(this.bow?'Bow':'Pistol');
      if(p.field==='m_Icon')return this.weaponIcon??'bow_icon';
      if(p.field==='m_HudGroupEnabled'||p.field==='m_HudEnabled')return this.hud;
      if(p.field==='m_ShouldBeVisible')return this.d.m_ShouldBeVisible;
      if(p.field==='m_AmmoIcon')return this.opts.noIcon?'':this.hudIcon;
      if(p.field==='m_CurrAmmo')return this.opts.current??this.items.find(x=>x.m_IconTexture===this.hudIcon)?.m_ItemCount??0;
      if(p.field==='m_TotalAmmo')return this.opts.total??-1;
      throw Error(p.field);
    }
    if(p.field==='CanBeShown')return this.hud;
    if(p.field==='DataContext')return this.d;
    if(p.field.startsWith('q'))return this.c[p.field];
    return this.ui[p.element+'.'+p.field];
  }
  write(p,v){
    if(p.class==='GuiCursorController'){
      assert.ok(p.field in this.cursorFlags);
      if(!this.opts.locked)this.cursorFlags[p.field]=v;
    }else if(p.type==='DataContext'){
      if(this.opts.noPin&&['m_FocusedElem','m_FocusedElemIndex'].includes(p.field))return;
      this.writes.push([p.field,v]);
      this.d[p.field]=v;
      if(p.field==='m_WantsToBeOpen'&&v)this.opens++;
      if(p.field==='m_WantsToBeOpen'&&v&&!this.opts.delay){this.d.m_ShouldBeVisible=1;this.run(23);}
      if(p.field==='m_WantsToBeOpen'&&!v&&this.opts.driftOnStop&&this.c.qPending){
        this.d.m_FocusedElemIndex=(this.weaponSlot+1)%4;
        this.d.m_FocusedElem=this.parts[this.d.m_FocusedElemIndex];
        this.run(110);
      }
    }else if(p.field.startsWith('q')){
      const prev=this.c[p.field];this.c[p.field]=v;
      if(p.field==='qHeld'&&v!==prev){const old=this.g;this.g=W;this.run(hold);this.g=old;}
      if(p.field==='qPulse'&&v!==prev){const old=this.g;this.g=W;this.run(pulse);this.g=old;}
    }else this.ui[p.element+'.'+p.field]=v;
  }
  e(src){
    if(src.src_node==null)return inputVal(src);
    const n=this.g[src.src_node],t=n.type.slice(7), k=src.src_prop;
    if(t==='OnInput')return this.value[n.id]||0;
    if(t==='OnFrame'){assert.equal(k,'delta t');return (this.opts.frameMs??16)/1000;}
    if(t==='GetEGameActionState'){assert.equal(k,'Result');return this.actions[this.e(n.Action)]??0;}
    if(t==='OnMouseMove'){assert.equal(k,'CursorScreenPos');return this.cursor;}
    if(t==='GetElementPtr'){assert.equal(n.field_path,panel.uuid+';quiver;1');return panel;}
    if(t==='MapScreenToElementLocal'){
      assert.equal(this.e(n.Element),panel);assert.equal(k,'LocalPos');
      const [x,y]=this.e(n.ScreenPos),scale=this.opts.scale??1;
      return [(x-this.opts.cx)/scale+340,(y-this.opts.cy)/scale+340,0];
    }
    if(t==='Vec3DecomposeToFloat')return this.e(n.Value)[{x:0,y:1,z:2}[k]];
    if(t==='For')return this.loops[n.id];
    if(t==='SelectUsingBool')return this.e(n[this.e(n.Selector)?'Value on True':'Value on False']);
    if(t==='StrToLower')return this.e(n.Value).toLowerCase();
    if(t==='StringNotEmpty')return +(this.e(n.Value).length>0);
    if(t==='LocalizedGet')return translated[keys.indexOf(this.e(n.Value))]??'';
    if(t==='WStringToUtf8')return this.e(n.Value);
    if(t==='HasValidDataContext')return 1;
    if(t.startsWith('Get'))return this.read(n.field_path);
    if(t==='CastTo')return this.e(n.InputPtr);
    if(t==='DecomposeClass'){const p=this.e(n.Pointer);assert.ok(p&&k in p,'Invalid field '+k);return p[k];}
    if(t==='VectorGetSize')return this.e(n.Vector).length;
    if(t==='VectorGetElementAt'){const a=this.e(n.Vector),i=this.e(n.Index);assert.ok(i>=0&&i<a.length);return a[i];}
    if(t==='IsNotNull')return +(this.e(n.Pointer)!=null);
    if(t==='FloatToVec2')return [this.e(n.x),this.e(n.y)];
    if(t==='DegToRadians')return this.e(n.Degrees)*Math.PI/180;
    if(t==='CompareEnum')return +(this.e(n.Value)===this.e(n['Other Value']));
    const a=n.Value1?this.e(n.Value1):this.e(n.Value),b=n.Value2&&this.e(n.Value2);
    switch(t) {
      case 'IntToFloat':return a;
      case 'AppendString':return String(a)+String(b);
      case 'IntToString':return String(a);
      case 'FloatToString':return a.toFixed(1);
      case 'AbsInt':case 'AbsFloat':return Math.abs(a);
      case 'SubtractInt':case 'SubtractFloat':return a-b;
      case 'AddInt':case 'AddFloat':return a+b;
      case 'MultiplyFloat':return a*b;
      case 'DivideFloat':assert.notEqual(b,0);return a/b;
      case 'MaxInt':case 'MaxFloat':return Math.max(a,b);
      case 'Sin':return Math.sin(a);
      case 'Cosinus':return Math.cos(a);
      case 'NegateFloat':return -a;
      case 'Vec2Length':return Math.hypot(...a);
      case 'Not':return +!a;
      case 'Or':return +(a||b);
      case 'And':return +(a&&b);
      case 'CompareString':case 'CompareInt':case 'CompareFloat':return +({Equal:a===b,Greater:a>b,Less:a<b,LessEqual:a<=b}[n.Comparator.value]);
      default:throw Error(n.type+' '+n.id);
    }
  }
  run(id){
    if(!id)return;
    const n=this.g[id],t=n.type.slice(7);
    if(this.g===W&&id===25){this.animations++;return;}
    if(this.g===W && id===44){this.run(307);this.run(19);return;}
    if(this.g===W && (id===125||id===135||id===102))return;
    if(t==='Branch')return this.run(this.e(n.Condition)?n.True:n.False);
    if(t==='SwitchInt'||t==='SwitchString')return this.run(n[this.e(n.Value)]??n.Default);
    if(t==='For'){
      const end=this.e(n.ToIndex);
      for(let j=this.e(n.FromIndex);j<end+Number(!!this.opts.inclusive);j++){this.loops[id]=j;this.run(n.Loop);}
      return this.run(n.Next);
    }
    if(t==='CastTo')return this.run(this.e(n.InputPtr)?n.Success:n.Failed);
    if(t==='Sequence'){this.run(n.Action0);for(const label of n.sequence)this.run(n[label]);return;}
    if(t==='StartTimer')this.timeout=this.ms+this.e(n.Duration)*1000;
    else if(t.startsWith('Set'))this.write(n.field_path,this.e(n.Value));
    else if(t==='EmitGameDataEvent'){
      this.events.push(n.msg_rtti);
      switch(n.msg_rtti){
        case 'QuickSelectChangeSlotEvt':{
          const inc=this.e(n.m_Next)?1:-1;this.steps.push(inc);
          this.sentAt=this.frameNumber;
          if(!this.opts.ignore){
            const count=this.items.length;
            let i=(this.a.m_SelectedIndex+inc+count)%count;
            if(this.opts.skip)for(let k=0;k<count&&this.items[i]?.m_ItemCount===0;k++)i=(i+inc+count)%count;
            assert.ok(this.items[i]);
            this.after(this.opts.stepDelay??0,()=>{
              this.a.m_SelectedIndex=i;
              this.changedAmmo=true;
              this.equippedIcon=this.items[i].m_IconTexture;
              if(this.opts.showSteps)this.hudIcon=this.items[i].m_IconTexture;
            });
          }break;
        }
        case 'QuickSelectSelectRequestEvt':{
          this.weaponSlot=this.d.m_FocusedElemIndex;
          this.weaponRequests.push(this.weaponSlot);
          assert.ok(!this.c.qActive&&!this.c.qOwnsWheel,'Unexpected weapon selection during Quiver');
          break;
        }
        case 'QuickSelectCloseRequestEvt':
          // A manual Q/E followed by Esc keeps the last ammo change.
          if(this.changedAmmo){
            this.changedAmmo=false;
            this.out.push(this.a.m_SelectedIndex);
            const icon=this.equippedIcon;
            this.after(this.opts.hudDelay??0,()=>{this.hudIcon=icon;});
          }
          this.closedAt=this.frameNumber;this.d.m_ShouldBeVisible=0;
          if(this.opts.resetOnClose)this.a.m_SelectedIndex=0;
          break;
        default:throw Error(n.msg_rtti);
      }
    }else if(!t.startsWith('On')) throw Error(t);
    this.run(n.Next);
  }
  key(v){this.g=G;this.value[r]=v;this.run(r);this.g=W;}
  after(frames,fn){if(!frames)fn();else this.delayed.push({due:this.frameNumber+frames,fn});}
  chooseExternal(index){this.a.m_SelectedIndex=index;this.hudIcon=this.equippedIcon=this.items[index].m_IconTexture;}
  send(id,value=1){this.g=G;this.value[id]=value;this.run(id);this.g=W;}
  // Physical mouse deltas in screen coordinates. DL2 GUI axes report
  // positive left/up, unlike the positions from CursorScreenPos.
  move(x,y){this.send(dx,-x);this.send(dy,-y);}
  point(x,y){this.cursor=[this.opts.cx+x*this.opts.scale,this.opts.cy+y*this.opts.scale];this.run(motion);}
  advance(ms){this.ms+=ms;if(this.ms>=this.timeout){this.timeout=Infinity;this.run(timerEnd);}}
  tick(){
    this.frameNumber++;this.advance(this.opts.frameMs??16);
    const todo=this.delayed;this.delayed=[];
    for(const job of todo){if(job.due<=this.frameNumber)job.fn();else this.delayed.push(job);}
    if(hotkey==='4'){this.g=G;this.run(handler(G,'OnFrame'));this.g=W;}
    this.run(frame);frames++;
  }
  start(){this.key(1);this.advance(180);this.tick();}
  tap(ms=65){
    const snapshot=()=>[this.opens,this.events.length,this.writes.length,this.equippedIcon,this.animations];
    const before=snapshot();
    this.key(1);this.advance(ms);assert.equal(this.ui['quiver.Visible']??0,0);
    this.release();assert.equal(this.ui['quiver.Visible']??0,0);
    assert.deepEqual(snapshot(),before,'A short press must not submit or undo a choice');
  }
  finish(){for(let i=0;i<Math.ceil(2600/(this.opts.frameMs??16))&&this.c.qActive;i++)this.tick();assert.equal(this.c.qActive,0);assert.equal(this.d.m_ShouldBeVisible,0);assert.equal(this.ui['quiver.Visible']??0,0);assert.equal(this.ui['quiverCommit.Visible']??0,0);assert.equal(this.c.qPending,0);}
  release(){this.key(0);this.finish();}
  assertPreview(){
    assert.equal(this.ui['quiver.Visible'],1);
    assert.ok(drawLocked(this),'The bow must be guarded throughout preview');
    assert.equal(this.c.qPending,0);
    assert.equal(this.d.m_ShouldBeVisible,0);
    assert.deepEqual(this.writes,[],'no controller writes in preview');
    assert.deepEqual(this.events,[],'no native events in preview');
    assert.equal(this.animations,0);
  }
}
function aimAt(h,i,delta=0){
  const a=i*Math.PI*2/7+delta;
  h.move(28*Math.sin(a)-h.c.qX,-28*Math.cos(a)-h.c.qY);h.tick();
  assert.equal(h.c.qTarget,i);
  assert.equal(h.ui['quiver/name.TextValue'],names[i]);
  assert.equal(h.ui['quiver/hot'+i+'.Visible'],1);
  assert.equal(h.ui['quiver/item'+i+'/icon.Opacity'],1);
}
// Exercise the real visibility graph for a hold with either release order.
// The engine's player-action dispatcher is outside this simulator.
for(const when of ['before','during','neither'])for(const end of ['select','noMove','escape','bowLost','hudLost']){
  const h=new Harness([50,30,30],0);
  const mouse=v=>h.actions._ACTION_GUI_MOUSE_LMB=v;
  mouse(+(when==='before'));h.key(1);h.advance(179);assert.ok(!drawLocked(h));
  h.advance(1);h.assertPreview();
  if(when==='during')mouse(1);
  h.tick();h.assertPreview();
  if(end==='select')aimAt(h,2);
  if(end==='escape')h.run(108);
  if(end==='bowLost')h.bow=false;
  if(end==='hudLost')h.hud=0;
  h.tick();h.release();
  assert.equal(drawLocked(h),when!=='neither'&&end!=='bowLost'&&end!=='hudLost',when+' '+end);
  assert.deepEqual(h.out,end==='select'?[2]:[]);
  mouse(0);h.tick();assert.ok(!drawLocked(h));
  mouse(1);h.tick();assert.ok(!drawLocked(h),'A fresh press must pass through');
  tests++;
}
for(const mode of ['tap','late','timeout','up','notBow','notDrawing','stock','hud','releaseFirst']){
  const h=new Harness([50,30,30],0);
  h.actions._ACTION_GUI_MOUSE_LMB=+(mode!=='notDrawing');
  h.d.m_AllowOpen=+(mode==='notBow'||mode==='releaseFirst');
  if(mode==='notBow')h.bow=false;
  if(mode==='tap'){h.tap(179);h.advance(500);assert.ok(!drawLocked(h));tests++;continue;}
  h.start();
  if(mode==='releaseFirst'){
    h.assertPreview();h.actions._ACTION_GUI_MOUSE_LMB=0;h.tick();h.assertPreview();
    h.release();assert.ok(!drawLocked(h));tests++;continue;
  }
  assert.ok(!drawLocked(h));assert.ok(!h.ui['quiver.Visible']);
  if(mode==='late')assert.equal(h.c.qWaitCancel,1);
  if(mode==='timeout')for(let i=0;i<30;i++)h.tick();
  if(mode==='up')h.key(0);
  if(mode==='stock'){h.value[40]=1;h.run(40);h.value[40]=0;}
  if(mode==='hud')h.hud=0;
  h.d.m_AllowOpen=1;h.tick();
  if(mode==='late'){h.assertPreview();h.actions._ACTION_GUI_MOUSE_LMB=0;}
  else {assert.ok(!h.ui['quiver.Visible']);assert.ok(!drawLocked(h));}
  h.key(0);assert.ok(!drawLocked(h));tests++;
}
// Cases where stock arrows are missing, have zero inventory, or the engine
// reorders the list. The visual index is not the native selection index.
for(let mask=0;mask<128;mask++){
  const all=icons.map((_,i)=>mask&(1<<i)?(i+1)*3:0);
  for(const compact of [false,true]){
    const order=[5,0,6,3,2,4,1].filter(i=>!compact||all[i]);
    const amounts=order.map(i=>all[i]),sel=amounts.findIndex(Boolean);
    for(let i=0;i<7;i++){
      const h=new Harness(amounts,sel,{order,skip:!compact,inclusive:!!(i%2)});
      h.start();assert.equal(h.animations,0);
      h.assertPreview();
      if(amounts.length)for(let k=0;k<7;k++){
        assert.equal(h.ui['quiver/item'+k+'/qty.TextValue'],String(all[k]));
        assert.equal(h.ui['quiver/item'+k+'/icon.Opacity'],k===(order[sel]??0)?1:all[k]?0.84:0.38);
      }
      aimAt(h,i,i%2?0.31:-0.31);
      h.assertPreview();
      const current=order[sel]??0;
      h.release();assert.deepEqual(h.out,all[i]&&i!==current?[order.indexOf(i)]:[]);
      assert.equal(h.opens,Number(i!==current));
      if(h.opens)for(const field of ['m_MenuBlurValue','m_Desaturate','m_SlomoValue'])assert.equal(h.d[field],0);
      if(!all[i])assert.equal(h.steps.length,0);
      tests++;
    }
  }
}
for(const slot of [0,1,2,3]){
  for(const reason of ['ok','locked','wrongType','null','notReady','noPin','small','missing','escape','noHud','empty']){
    const h=new Harness([55,0,10,9],0,{cold:true,slot,noPin:reason==='noPin'});
    if(reason==='locked')h.parts[slot].m_IsLocked=1;
    if(reason==='wrongType')h.parts[slot].m_ItemInfo.m_WeaponType='Melee';
    if(reason==='null')h.parts[slot].m_ItemInfo=null;
    if(reason==='small')h.d.m_WheelParts=h.d.m_WheelParts.filter(o=>o.m_SlotIndex!==slot);
    if(reason==='missing')h.d.m_WheelParts=[null,null,null,null];
    h.start();
    assert.equal(h.c.qActive,1);assert.equal(h.ui['quiver.Visible'],1);
    assert.equal(h.ui['quiver/item0/qty.TextValue'],'55');
    assert.equal(h.ui['quiver/item2/qty.TextValue'],'-');
    for(let i=0;i<61;i++)h.tick();
    aimAt(h,2);
    h.assertPreview();
    assert.equal(h.d.m_FocusedElem,null);
    h.key(0);
    assert.equal(h.ui['quiver.Visible'],0);
    assert.equal(h.ui['quiverCommit.Visible'],1);
    h.tick();
    const pinned=['ok','notReady','empty','escape','noHud'].includes(reason);
    assert.equal(h.d.m_FocusedElemIndex,pinned?slot:-1);
    assert.equal(h.d.m_FocusedElem,pinned?h.parts[slot]:null);
    for(let i=0;i<8;i++)h.tick();
    assert.equal(h.ui['quiver.Visible'],0);
    if(pinned&&reason!=='notReady')h.d.m_AmmoSwitch=reason==='empty'?{m_AmmoItems:[],m_SelectedIndex:-1}:h.a;
    h.move(0,-90);
    assert.equal(h.c.qTarget,2);
    if(reason==='escape')h.run(108);
    if(reason==='noHud'){h.hud=0;h.tick();}
    h.finish();assert.deepEqual(h.out,reason==='ok'?[2]:[]);tests++;
  }
}
for(const edge of ['nonbow','escape','nohud','focus','ignored','backToCenter','lostStock','3','3again','delay','retarget','extra','zero','quick','lostfocus']){
  const h=new Harness([55,7,5,0,3,0,2,11],0,{ignore:edge==='ignored',delay:['delay','quick'].includes(edge)});
  if(edge==='3'){h.value[40]=1;h.run(40);h.value[40]=0;h.run(40);assert.deepEqual(h.weaponRequests,[2]);assert.equal(h.animations,1);tests++;continue;}
  if(edge==='nonbow')h.bow=false;
  if(edge==='nohud')h.hud=0;
  h.start();
  if(edge==='nonbow'||edge==='nohud'){assert.equal(h.c.qActive,0);h.release();tests++;continue;}
  if(edge==='quick'){h.release();assert.deepEqual(h.out,[]);tests++;continue;}
  aimAt(h,6);
  if(edge==='escape')h.run(108);
  if(edge==='focus')h.d.m_FocusedElemIndex=0;
  if(edge==='lostfocus')h.d.m_FocusedElem=null;
  if(edge==='backToCenter')h.move(-h.c.qX,-h.c.qY);
  if(edge==='lostStock')h.items.forEach(x=>x.m_ItemCount=0);
  if(edge==='retarget')aimAt(h,2);
  if(edge==='zero')aimAt(h,3);
  if(edge==='extra')h.items[6].m_IconTexture='ammo_arrow_deepfreeze';
  h.key(0);
  if(edge==='delay'){for(let i=0;i<17;i++)h.tick();h.d.m_ShouldBeVisible=1;h.run(23);}
  h.finish();
  if(edge==='3again'){
    h.value[40]=1;h.run(40);h.value[40]=0;h.run(40);assert.deepEqual(h.weaponRequests,[2]);assert.equal(h.animations,1);
  }else assert.deepEqual(h.out,edge==='delay'||edge==='lostfocus'||edge==='focus'?[6]:edge==='retarget'?[2]:[],edge);
  tests++;
}
// A late list must not indirectly request the blocking controller while aiming.
// Borrow numbers from the normal wheel and discard stale indexes on release.
for(const mode of ['cold','stock','retained','empty','delay','dropped','pickedUp','mixed','bowLost','cancel','current','centre','stockPriority','expired','quickDrag','hidden']){
  const h=new Harness([55,0,10,9],0,{cold:true,delay:mode==='expired'});
  if(mode==='stock'){
    h.d.m_ShouldBeVisible=1;h.d.m_AmmoSwitch=h.a;h.tick();
    h.d.m_ShouldBeVisible=0;h.d.m_AmmoSwitch=null;
  }
  if(['retained','dropped','pickedUp'].includes(mode))h.d.m_AmmoSwitch=h.a;
  h.start();
  const known=['stock','retained','dropped','pickedUp'].includes(mode);
  assert.equal(h.ui['quiver/item2/qty.TextValue'],known?'10':'-');
  h.items[0].m_ItemCount=53;
  for(let i=0;i<120;i++){
    if(i===14){
      h.d.m_AmmoSwitch=h.a;
      h.run(handler(W,'OnFieldChanged',null,'m_ShowAmmoSwitch'));
      assert.equal(h.ui['quiver/item2/qty.TextValue'],'10');
    }
    h.tick();
  }
  assert.equal(h.ui['quiver/item0/qty.TextValue'],'53');
  const slot=mode==='pickedUp'?1:mode==='current'?0:2;
  if(mode==='quickDrag')h.move(30,0);
  else if(mode!=='centre')aimAt(h,slot);
  h.assertPreview();
  if(mode==='cancel')h.run(108);
  if(mode==='bowLost')h.bow=false;
  if(mode==='hidden')h.hud=0;
  if(mode==='stockPriority'){
    h.value[40]=1;h.run(40);
    assert.equal(h.c.qActive,0);assert.equal(h.animations,1);
    h.key(0);assert.equal(h.d.m_ShouldBeVisible,1);
    h.value[40]=0;h.run(40);h.finish();tests++;continue;
  }
  if(mode==='mixed')h.a.m_AmmoItems=h.items.map(x=>({...x,m_IconTexture:'crossbow_bolt'}));
  if(mode==='empty')h.a.m_AmmoItems=[];
  if(mode==='dropped')h.items[2].m_ItemCount=0;
  if(mode==='pickedUp')h.items[1].m_ItemCount=8;
  if(mode==='delay')h.d.m_AmmoSwitch=null;
  h.key(0);
  assert.equal(h.ui['quiver.Visible'],0);
  if(mode==='delay'){for(let i=0;i<14;i++)h.tick();h.d.m_AmmoSwitch=h.a;}
  h.finish();
  const succeeds=['cold','stock','retained','delay','pickedUp','quickDrag'].includes(mode);
  assert.deepEqual(h.out,succeeds?[slot]:[],mode);
  if(['cancel','bowLost','hidden','centre','current'].includes(mode)){
    assert.deepEqual(h.writes,[]);assert.deepEqual(h.events,[]);
  }else assert.equal(h.opens,1);
  if(succeeds){
    h.d.m_AmmoSwitch=null;h.start();
    assert.equal(h.ui['quiver/item2/qty.TextValue'],'10');
    assert.equal(h.ui['quiver/item0/qty.TextValue'],'53');
    h.release();assert.equal(h.opens,1);
  }
  tests++;
}
// Check every ordered pair. A tap after an explicit selection must leave
// the equipped type alone, even if the native vector has been reordered.
for(const noIcon of [false,true])for(let a=0;a<7;a++)for(let b=0;b<7;b++){
  if(a===b)continue;
  const order=[5,2,4,0,1,6,3];
  const h=new Harness(order.map(i=>i+1),order.indexOf(a),{order,noIcon});
  h.tap(100);assert.equal(h.opens,0);
  h.start();aimAt(h,b);h.release();
  assert.equal(h.equippedIcon,icons[b]);
  h.items.reverse();h.a.m_SelectedIndex=h.items.findIndex(e=>e.m_IconTexture===icons[b]);
  for(const tm of [0,50,179,31,106]){
    h.tap(tm);
    assert.equal(h.items[h.a.m_SelectedIndex].m_IconTexture,icons[b]);
  }
  assert.equal(h.out.length,1);assert.equal(h.animations,0);
  h.advance(300);assert.equal(h.ui['quiver.Visible'],0);
  h.start();aimAt(h,a);h.release();
  assert.equal(h.equippedIcon,icons[a]);assert.equal(h.out.length,2);
  tests++;
}
for(const mode of ['onlyNormal','manual','empty','cancel','hide','nonBow','hold','staleTimer','third','failed','noFocus','repeat']){
  const h=new Harness([55,0,8,2],0,{skip:true});
  if(mode==='onlyNormal'){
    h.items[2].m_ItemCount=0;h.items[3].m_ItemCount=0;
    for(let i=0;i<5;i++)h.tap();
    h.advance(350);assert.equal(h.opens,0);assert.deepEqual(h.out,[]);
    assert.equal(h.ui['quiver.Visible'],0);tests++;continue;
  }
  h.chooseExternal(2);
  if(mode==='empty')h.items[0].m_ItemCount=0;
  if(mode==='nonBow')h.bow=false;
  if(mode==='failed')h.opts.ignore=true;
  if(mode==='noFocus'){h.opts.noPin=true;h.d.m_FocusedElem=null;}
  if(mode==='third'){
    h.start();aimAt(h,3);h.release();h.tap();h.tap();
    assert.deepEqual(h.out,[3]);assert.equal(h.equippedIcon,icons[3]);
  }else if(mode==='hold'||mode==='staleTimer'||mode==='repeat'){
    if(mode==='staleTimer'){h.key(1);h.advance(120);h.run(108);h.release();}
    h.key(1);h.advance(100);if(mode==='repeat')h.key(1);
    h.advance(79);assert.equal(h.ui['quiver.Visible']??0,0);
    h.advance(1);h.assertPreview();h.release();
    assert.equal(h.opens,0);assert.deepEqual(h.out,[]);
  }else if(mode==='cancel'||mode==='hide'){
    h.key(1);h.advance(70);
    if(mode==='cancel')h.run(108);
    else {h.g=G;h.hud=0;h.run(handler(G,'OnFieldChanged','.','CanBeShown'));h.g=W;h.hud=1;}
    h.release();h.advance(250);assert.equal(h.opens,0);assert.deepEqual(h.out,[]);
  }else{
    h.tap();
    if(mode==='manual')h.tap();
    assert.deepEqual(h.out,[]);assert.equal(h.equippedIcon,icons[2]);
  }
  tests++;
}
for(let slot=0;slot<7;slot++)for(const [current,total,expected] of [[54,-1,54],[0,-1,0],[-1,-1,36],[-1,22,22],[3,40,3]]){
  const h=new Harness(Array(7).fill(36),slot,{current,total});
  h.start();h.assertPreview();
  assert.equal(h.ui['quiver/item'+slot+'/qty.TextValue'],String(expected));
  assert.equal(h.ui['quiver/amount.TextValue'],expected+' / 60');
  aimAt(h,(slot+1)%7);
  assert.equal(h.ui['quiver/amount.TextValue'],'36 / 60');
  assert.equal(h.ui['quiver/hot'+slot+'.Visible'],0);
  assert.equal(h.ui['quiver/hot'+((slot+1)%7)+'.Visible'],1);
  tests++;
}
// Only the centre includes capacity. Test cold cache, zero, full inventory,
// and switching the highlighted type while the wheel remains open.
for(let slot=0;slot<7;slot++){
  const h=new Harness(Array(7).fill(60),(slot+1)%7,{cold:true});
  h.start();aimAt(h,slot);
  assert.equal(h.ui['quiver/amount.TextValue'],'- / 60');
  h.d.m_AmmoSwitch=h.a;
  for(const qty of [0,1,30,59,60]){
    h.items[slot].m_ItemCount=qty;
    h.run(handler(W,'OnFieldChanged',null,'m_ShowAmmoSwitch'));
    assert.equal(h.ui['quiver/amount.TextValue'],qty+' / 60');
    assert.equal(h.ui['quiver/item'+slot+'/qty.TextValue'],String(qty));
    h.assertPreview();
  }
  h.release();assert.equal(h.equippedIcon,icons[slot]);tests++;
}
// Drive the generated cursor graph from screen-space events, including
// ultrawide and different HUD scales, and both sides of each sector.
for(const [cx,cy,scale] of [[960,540,1],[1280,720,4/3],[1720,720,4/3],[1920,1080,2],[640,360,2/3]]){
  for(let i=0;i<7;i++)for(const offset of [-0.44,0,0.44]){
    const h=new Harness([54,30,30,30,30,30,30],1,{cx,cy,scale});
    h.start();h.point(0,0);h.tick();assert.equal(h.c.qMoved,0);
    const a=2*Math.PI*i/7+offset;
    h.point(210*Math.sin(a),-210*Math.cos(a));
    h.move(-9,11);h.tick();h.assertPreview();
    assert.equal(h.c.qTarget,i);
    for(let k=0;k<7;k++)assert.equal(h.ui['quiver/hot'+k+'.Visible'],+(i===k));
    assert.equal(h.ui['quiver/name.TextValue'],names[i]);
    h.release();assert.deepEqual(h.out,i===1?[]:[i]);tests++;
  }
}
for(const mode of ['locked','recenter','prehold','prev','next','wrap','empty','scrollAfterPoint','pointerAfterScroll','quickUp']){
  const h=new Harness([54,30,30,30,30,30,mode==='empty'?0:30],0,{cx:1280,cy:720,scale:4/3});
  if(mode==='prehold'){
    h.key(1);h.point(-200,-100);h.send(scroll[1]);h.advance(180);h.tick();h.release();
    assert.equal(h.opens,0);tests++;continue;
  }
  h.start();
  if(mode==='locked'){h.point(0,0);h.move(-20,0);h.point(0,0);}
  if(mode==='recenter'){h.point(200,40);h.tick();h.point(0,0);}
  if(mode==='prev'||mode==='empty')h.send(scroll[0]);
  if(mode==='next')h.send(scroll[1]);
  if(mode==='wrap')for(let i=0;i<7;i++){h.send(scroll[1]);h.tick();}
  if(mode==='scrollAfterPoint'){h.point(200,40);h.tick();h.send(scroll[1]);}
  if(mode==='pointerAfterScroll'){h.send(scroll[0]);h.tick();h.point(200,40);}
  if(mode==='quickUp')h.point(200,40);else h.tick();
  const expected={locked:5,recenter:2,prev:6,next:1,scrollAfterPoint:3,pointerAfterScroll:2,quickUp:2}[mode];
  h.assertPreview();h.release();assert.deepEqual(h.out,expected?[expected]:[],mode);tests++;
}
// Exercise dispatch without an intervening OnFrame. Absolute motion must
// not suppress relative input or scrolling for the rest of the gesture.
for(const pc of [0,1])for(const show of [0,1])for(const locked of [false,true]){
  for(const mode of ['point','axisAfterPoint','z','duplicate','cancel','hide','centre','weaponWheel','tap','keyboard','hover']){
    const h=new Harness([54,30,30,30,30,30,30],0,{pc,show,locked,cx:1280,cy:720,scale:4/3});
    const initial={...h.cursorFlags};
    h.send(input('slot3'));h.send(input('wheel'),1);h.move(30,40);
    assert.equal(h.c.qPulse,0);
    if(mode==='tap'){h.tap();assert.deepEqual(h.cursorFlags,initial);tests++;continue;}
    h.start();
    assert.deepEqual(h.cursorFlags,locked?initial:{m_PcCursorEnabled:1,m_ShowPCCursor:1});
    assert.equal(h.ui['quiver/signal.TextValue'],publicBuild?undefined:(locked&&!pc?'C- ':'C+ ')+'0');
    let dest;
    if(mode==='point'){h.point(250,40);h.tick();dest=2;}
    if(mode==='axisAfterPoint'){h.point(-160,0);h.tick();h.move(90,0);h.tick();dest=2;}
    if(mode==='z'||mode==='duplicate'){
      h.send(input('wheel'),1);dest=6;
      if(mode==='duplicate')h.send(scroll[0]);
    }
    if(mode==='keyboard'||mode==='hover'){
      for(let i=0;i<7;i++){
        if(mode==='keyboard')h.send(input('slot'+i));
        else h.run(handler(W,'OnMouseEnter','quiver/item'+i));
        assert.equal(h.ui['quiver/name.TextValue'],names[i]);
        h.tick();assert.equal(h.c.qTarget,i);
      }
      dest=6;
    }
    if(mode==='cancel'){h.point(250,40);h.run(108);}
    if(mode==='hide'){h.hud=0;h.tick();}
    if(mode==='centre'){h.point(250,40);h.point(0,0);h.tick();dest=2;}
    if(mode==='weaponWheel'){
      h.value[40]=1;h.run(40);
      assert.deepEqual(h.cursorFlags,initial);
      h.value[40]=0;h.run(40);h.out=[];
    }
    if(dest!==undefined){
      assert.equal(h.ui['quiver/name.TextValue'],names[dest]);
      if(publicBuild)assert.equal(h.ui['quiver/signal.TextValue'],undefined);
      else assert.match(h.ui['quiver/signal.TextValue'],/^[MEZKH] [1-9]/);
    }
    h.key(0);assert.deepEqual(h.cursorFlags,initial);h.finish();
    assert.deepEqual(h.out,dest===undefined?[]:[dest],mode);
    tests++;
  }
}
{
  const action=additions.find(s=>s.includes('EKey__5,')).match(/AddAction\((\w+),/)[1];
  const channel=group.objects[0].objects.find(o=>o.components.at(-1).SpecificAction===action).Id;
  const h=new Harness([54,30,30,30,30,30,30],0,{locked:true});
  h.send(input(channel));assert.equal(h.c.qPulse,0);assert.equal(h.opens,0);
  h.start();h.send(input(channel));
  assert.equal(h.ui['quiver/name.TextValue'],'&Ammo_Arrow_Explosive_N&');
  h.release();assert.deepEqual(h.out,[2]);
  h.tap();assert.deepEqual(h.out,[2]);tests++;
}
// Use actual polled action names with no simulated OnInput/OnMouseMove event.
// The primary directions must win over the generic and re-centred cursor data.
const stockCounts=[54,30,30,30,30,30,30];
// Reproduce a final upward motion crossing into the hammer sector while
// the native controller is closing. The arrow remains selected even if
// the focused weapon changes synchronously or in a later HUD callback.
for(const slot of [0,1,2,3])for(let from=1;from<7;from++){
  for(const driftOnStop of [false,true]){
    const h=new Harness(stockCounts,from,{slot,driftOnStop,stepDelay:1});
    h.start();h.actions={_ACTION_GUI_MOUSE_Y_AXIS:20};h.tick();
    assert.equal(h.c.qTarget,0);assert.equal(h.ui['quiver/name.TextValue'],names[0]);
    h.key(0);assert.equal(h.ui['quiverCommit.Visible'],1);
    for(let i=0;i<45&&!h.c.qClosing;i++)h.tick();
    assert.equal(h.c.qClosing,1);assert.equal(h.c.qBowSlot,slot);
    assert.equal(h.ui['quiverCommit.Visible'],1);
    const hammer=(slot+1)%4;
    if(driftOnStop)assert.equal(h.d.m_FocusedElem,h.parts[hammer]);
    h.d.m_FocusedElemIndex=hammer;h.d.m_FocusedElem=h.parts[hammer];
    h.run(110);h.finish();h.actions={};
    assert.equal(h.equippedIcon,icons[0]);assert.deepEqual(h.out,[0]);
    assert.equal(h.events.filter(e=>e==='QuickSelectCloseRequestEvt').length,1);
    h.d.m_ShouldBeVisible=1;h.run(110);h.tick();h.run(110);
    assert.deepEqual(h.weaponRequests,[]);assert.equal(h.weaponSlot,slot);
    h.d.m_ShouldBeVisible=0;
    if(!driftOnStop){h.tick();assert.equal(h.c.qOwnsWheel,0);}
    // A real 3 press should still be able to equip that same item.
    h.value[40]=1;h.run(40);h.value[40]=0;h.run(40);
    assert.deepEqual(h.weaponRequests,[hammer]);assert.equal(h.weaponSlot,hammer);
    tests++;
  }
}
for(const drift of ['both','index','pointer','sameIndexMelee','locked','nullInfo','equippedChanged']){
  const h=new Harness(stockCounts,5,{slot:2});
  h.start();aimAt(h,0);h.key(0);
  for(let f=0;f<10&&!h.steps.length;f++)h.tick();
  assert.equal(h.steps.length,1);
  if(drift==='both'||drift==='index')h.d.m_FocusedElemIndex=0;
  if(drift==='both'||drift==='pointer')h.d.m_FocusedElem=h.parts[0];
  if(drift==='sameIndexMelee')h.parts[2].m_ItemInfo.m_WeaponType='Melee';
  if(drift==='locked')h.parts[2].m_IsLocked=1;
  if(drift==='nullInfo')h.parts[2].m_ItemInfo=null;
  if(drift==='equippedChanged')h.d.m_EquippedElemIndex=0;
  h.finish();
  assert.equal(h.steps.length,1,drift);assert.deepEqual(h.weaponRequests,[],drift);
  assert.deepEqual(h.events,['QuickSelectChangeSlotEvt','QuickSelectCloseRequestEvt'],drift);
  tests++;
}
// Regression from gameplay: G reports +X/-Y for a down-left gesture.
// Feed the two raw axis values directly, without passing through move().
for(const [rawX,rawY,expected] of [[20,-20,4],[-20,20,1],[20,20,6],[-20,-20,3],
  [0,20,0],[-20,0,2],[20,0,5]]){
  for(const path of ['poll','event','lastFlick']){
    const h=new Harness(stockCounts,0);h.start();
    if(path==='poll')h.actions={_ACTION_GUI_MOUSE_X_AXIS:rawX,_ACTION_GUI_MOUSE_Y_AXIS:rawY};
    else {h.send(dx,rawX);h.send(dy,rawY);}
    if(path!=='lastFlick'){
      h.tick();h.actions={};h.tick();
      assert.equal(h.ui['quiver/name.TextValue'],names[expected],path+' '+rawX+','+rawY);
      assert.equal(h.ui['quiver/hot'+expected+'.Visible'],1);
    }
    h.release();assert.equal(h.equippedIcon,icons[expected]);
    if(expected){h.tap();h.tap();assert.equal(h.equippedIcon,icons[expected]);}
    tests++;
  }
}
for(const mode of ['primary','signed','gui','both'])for(const amount of [0.002,1,125]){
  for(let i=0;i<7;i++)for(const offset of [-0.445,0,0.445]){
    const h=new Harness(stockCounts,1,{cx:1280,cy:720,scale:4/3});
    h.start();
    const a=2*Math.PI*i/7+offset,x=amount*Math.sin(a),y=-amount*Math.cos(a);
    if(mode!=='gui'){
      const read=v=>mode==='signed'?v:Math.max(v,0);
      h.actions={_ACTION_SELECT_PRIMARY1:read(-y),_ACTION_SELECT_PRIMARY2:read(x),
        _ACTION_SELECT_PRIMARY3:read(y),_ACTION_SELECT_PRIMARY4:read(-x)};
    }
    if(mode==='gui'||mode==='both'){
      h.actions._ACTION_GUI_MOUSE_X_AXIS=mode==='both'?x:-x;
      h.actions._ACTION_GUI_MOUSE_Y_AXIS=mode==='both'?y:-y;
    }
    if(mode==='both'){h.move(30,40);h.point(-200,-90);h.point(0,0);}
    h.tick();h.actions={};h.point(0,0);h.tick();h.tick();
    h.assertPreview();
    assert.equal(h.ui['quiver/name.TextValue'],names[i],mode+' '+amount+' '+i);
    if(publicBuild)assert.equal(h.ui['quiver/signal.TextValue'],undefined);
    else assert.ok(h.ui['quiver/signal.TextValue'].startsWith(mode==='gui'?'G ':'P '));
    h.release();assert.equal(h.equippedIcon,icons[i]);tests++;
  }
}
for(const [action,value,result] of [['_ACTION_GUI_MOUSE_WHEEL',1,6],['_ACTION_GUI_MOUSE_WHEEL',-1,1],
  ['_ACTION_MULTILOOT_NEXT',1,1],['_ACTION_MULTILOOT_PREV',1,6]]){
  const h=new Harness(stockCounts,0);h.start();
  h.actions[action]=value;h.tick();h.tick();h.tick();
  assert.equal(h.c.qTarget,result);h.actions={};h.tick();h.release();
  assert.equal(h.equippedIcon,icons[result]);tests++;
}
if(hotkey==='4'){
  const h=new Harness(stockCounts,0);
  for(const [bow,hud,v] of [[false,1,0],[true,1,1],[true,0,0],[true,1,1],[false,1,0]]){
    h.bow=bow;h.hud=hud;h.tick();assert.equal(h.ui['quiverBow.Visible']??0,v);
  }
  tests++;
}
for(const stepDelay of [0,1,3])for(const hudDelay of [0,1,5,14])for(const stale of [false,true]){
  const order=[5,2,4,0,1,6,3];
  const h=new Harness(stockCounts,order.indexOf(0),{order,hudDelay,stepDelay,resetOnClose:stale,showSteps:false});
  if(stale)h.a.m_SelectedIndex=order.indexOf(6);
  h.start();h.send(input('slot2'));h.key(0);
  for(let i=0;i<35&&!h.c.qClosing;i++)h.tick();
  assert.equal(h.c.qClosing,1);assert.equal(h.equippedIcon,icons[2]);assert.equal(h.hudIcon,icons[0]);
  h.tick();assert.ok(h.closedAt>h.sentAt);assert.equal(h.out.length,1);assert.deepEqual(h.weaponRequests,[]);
  // A second fast tap while the native HUD is catching up must not open a
  // second controller, record a transient arrow, or change the target.
  h.key(1);h.key(0);assert.equal(h.opens,1);
  if(hudDelay>=5){
    h.hudIcon=icons[4];h.tick();h.hudIcon=icons[0];h.tick();
  }
  h.finish();
  for(let i=0;i<16;i++){h.tap();h.tick();assert.equal(h.equippedIcon,icons[2]);}
  assert.deepEqual(h.out.map(i=>order[i]),[2]);tests++;
}
for(const mode of ['failed','steps','late','empty','missing','noHUD','interrupted','onlyOne','staleMenu','differentBow']){
  const h=new Harness(stockCounts,0);
  h.start();h.send(input('slot2'));h.release();assert.equal(h.equippedIcon,icons[2]);
  if(mode==='failed')h.opts.ignore=true;
  if(mode==='steps')h.opts.showSteps=true;
  if(mode==='late')h.opts.hudDelay=50;
  if(mode==='empty')h.items[0].m_ItemCount=0;
  if(mode==='missing')h.items[0].m_IconTexture='not_an_arrow';
  if(mode==='noHUD')h.opts.noIcon=true;
  if(mode==='staleMenu')h.a.m_SelectedIndex=6;
  if(mode==='onlyOne'||mode==='interrupted'||mode==='differentBow'){
    h.key(1);h.advance(35);
    if(mode==='onlyOne'){h.hudIcon=icons[0];h.tick();h.hudIcon=icons[2];}
    if(mode==='interrupted')h.hud=0;
    if(mode==='differentBow')h.bow=false;
    h.release();
  }else h.tap();
  assert.deepEqual(h.out,[2]);assert.equal(h.opens,1);assert.equal(h.equippedIcon,icons[2],mode);
  tests++;
}
// Held 4 -> mouse gesture -> release. Additional down/up events while
// selecting, closing or waiting for the HUD cannot submit a second choice.
for(const when of ['pending','select','closed'])for(let i=1;i<7;i++){
  const h=new Harness(stockCounts,0,{stepDelay:2,hudDelay:5});
  h.start();
  const a=2*Math.PI*i/7;
  h.actions={_ACTION_GUI_MOUSE_X_AXIS:-20*Math.sin(a),_ACTION_GUI_MOUSE_Y_AXIS:20*Math.cos(a)};
  h.tick();h.actions={};h.key(0);
  if(when==='pending')assert.equal(h.c.qPending,1);
  if(when==='select'){
    for(let n=0;n<30&&!h.c.qClosing;n++)h.tick();
    assert.equal(h.c.qClosing,1);
  }
  if(when==='closed')h.finish();
  h.key(0);h.key(1);h.key(1);h.move(-40,30);h.send(input('slot0'));h.send(input('wheel'),1);h.key(0);
  h.finish();h.advance(250);
  for(let n=0;n<8;n++)h.tick();
  assert.equal(h.equippedIcon,icons[i]);assert.equal(h.hudIcon,icons[i]);
  assert.equal(h.opens,1);assert.deepEqual(h.out,[i]);assert.equal(h.ui['quiver.Visible'],0);
  tests++;
}
for(const ms of [0,1,65,125,179]){
  const h=new Harness(stockCounts,0);
  h.start();aimAt(h,2);h.release();
  h.key(1);h.advance(ms);h.send(input('slot0'));h.send(input('wheel'),1);h.move(-50,0);
  h.key(0);h.advance(500);h.tick();
  assert.equal(h.equippedIcon,icons[2]);assert.equal(h.opens,1);assert.deepEqual(h.out,[2]);
  assert.equal(h.ui['quiver.Visible'],0);assert.equal(h.c.qActive,0);tests++;
}
for(const removed of ['qLast','qPrevious','qTapTarget'])assert.ok(!(removed in init));
// A circular strip has a logical choice, a visual position and a delayed
// HUD. Do not equate any two of these in the controller test double.
class StripHarness extends Harness {
  constructor(start,layout,format='key',lag=0){
    const order=[0,1,6,4,2,3,5,7];
    super([53,30,30,30,29,30,30,0],order.indexOf(start),{order});
    this.logical=order.indexOf(start);this.layout=layout;this.format=format;this.lag=lag;
    this.inFlight=false;this.a={};this.d.m_AmmoSwitch=this.a;
    this.publishRows(this.logical);this.publishName(this.logical);
  }
  publishRows(logical){
    const center=this.layout==='center'?8:logical+8;
    const rowAt=i=>(i+logical-center+32)%8;
    this.a.m_SelectedIndex=this.layout==='offset'?center+1:center;
    this.a.m_AmmoItems=Array.from({length:24},(_,i)=>{
      const source=this.items[rowAt(i)];
      return {...source,m_IsEquipped:this.format!=='row'&&i===center};
    });
  }
  publishName(logical){
    const key=this.items[logical].m_ItemName;
    this.a.m_SelectedAmmoName=({key,local:translated[keys.indexOf(key)],bullet:key.replace('Ammo_','Bullet_'),
      marked:'',row:''})[this.format];
  }
  run(id){
    if(this.g!==W||!id)return super.run(id);
    const n=W[id];
    if(n.msg_rtti==='QuickSelectChangeSlotEvt'){
      assert.equal(this.inFlight,false,'Duplicate step before native selection settles');
      this.events.push(n.msg_rtti);
      const dir=this.e(n.m_Next)?1:-1;this.steps.push(dir);
      const next=(this.logical+dir+8)%8;
      this.inFlight=true;
      if(this.lag<0)this.publishName(next);
      if(this.lag>0)this.publishRows(next);
      this.after(Math.abs(this.lag),()=>{
        this.logical=next;this.publishRows(next);this.publishName(next);this.inFlight=false;
      });
      return;
    }
    if(n.msg_rtti==='QuickSelectCloseRequestEvt'&&this.c.qPending&&this.steps.length){
      assert.equal(this.inFlight,false,'Premature selection '+JSON.stringify([this.layout,this.format,this.lag,this.logical,this.c.qNamed,this.c.qAtIndex,this.c.qMarked]));
      this.out.push(this.logical);
      const icon=this.items[this.logical].m_IconTexture;
      this.equippedIcon=icon;
      this.after(23,()=>{this.hudIcon=icon;});
    }
    super.run(id);
  }
}
// Last visible labels on the recording, followed by the starting HUD icon
// on each independent gesture. 7 stands for the unlisted zero-count row.
const recorded=[[0,1],[2,3],[1,4],[0,3],[7,4],[5,6],[3,5],[2,3]];
for(const layout of ['padded','center','offset'])for(const format of ['key','bullet','local','marked','row']){
  if(layout==='offset'&&format==='row')continue;
  for(const lag of ['row','marked'].includes(format)?[0]:[-3,0,3]){
    for(const [start,desired] of recorded){
      const h=new StripHarness(start,layout,format,lag);
      h.start();aimAt(h,desired);h.key(0);
      const locked=h.c.qRequested;
      h.run(121);h.run(122);h.move(-80,99);h.send(input('slot0'));
      assert.equal(h.steps.length,0);assert.equal(locked,desired);
      h.finish();
      assert.deepEqual(h.out.map(i=>h.items[i].m_IconTexture),[icons[desired]],
        JSON.stringify({layout,format,lag,start,desired,steps:h.steps,selected:h.logical}));
      assert.ok(h.steps.length<=7);assert.equal(new Set(h.steps).size,1);
      for(let f=0;f<25;f++)h.tick();
      assert.equal(h.hudIcon,icons[desired]);assert.equal(h.opens,1);
      h.tap();assert.equal(h.equippedIcon,icons[desired]);tests++;
    }
  }
}
for(const mode of ['unavailable','contradiction','frozen','oneFrame','vanilla']){
  const h=new Harness(stockCounts,2);
  if(mode==='vanilla'){
    h.value[40]=1;h.run(40);h.run(121);h.run(122);
    assert.deepEqual(h.steps,[1,-1]);h.value[40]=0;h.run(40);tests++;continue;
  }
  h.start();aimAt(h,4);
  if(mode==='unavailable')h.items[4].m_ItemCount=0;
  if(mode==='contradiction')h.nativeName=names[4];
  if(mode==='frozen')h.opts.ignore=true;
  if(mode==='oneFrame')h.nativeName=names[4];
  h.key(0);h.tick();
  if(mode==='oneFrame')h.nativeName=undefined;
  h.finish();
  assert.deepEqual(h.out,mode==='oneFrame'?[4]:[]);
  if(mode==='frozen')assert.equal(h.steps.length,1);
  if(['unavailable','contradiction'].includes(mode))assert.equal(h.steps.length,0);
  tests++;
}
// 16:41:57 recording. Each row is [first frame after key-up, starting
// icon, last visible label, actual v8.6 icon, HUD latency in 60Hz frames].
const recorded86=[
  [92,1,0,0,15],[290,0,5,4,18],[437,4,5,5,16],[541,5,0,0,17],
  [647,0,5,2,17],[883,2,1,1,17],[990,1,5,4,17],[1145,4,0,0,19],
  [1289,0,5,2,18],[1511,2,1,1,18],[1676,1,0,0,17],[1818,0,5,4,18]
];
const nativeOrder=[0,1,6,4,2,3,5];
const waitMs=(h,ms)=>{for(let n=0;n<Math.ceil(ms/(h.opts.frameMs??16));n++)h.tick();};
function pick(h,goal){
  h.start();
  const a=goal*Math.PI*2/7;
  h.actions={_ACTION_GUI_MOUSE_X_AXIS:-20*Math.sin(a),_ACTION_GUI_MOUSE_Y_AXIS:20*Math.cos(a)};
  h.tick();h.actions={};assert.equal(h.ui['quiver/name.TextValue'],names[goal]);
  h.key(0);assert.equal(h.c.qRequested,goal);h.finish();
}
for(const stepDelay of [6,9,12]){
  const h=new Harness(stockCounts,0,{order:nativeOrder,stepDelay});
  pick(h,5);
  assert.deepEqual(h.steps,[-1]);assert.equal(h.equippedIcon,icons[5]);
  assert.equal(h.delayed.length,0);tests++;
}
// All start/goal pairs on both a seven-type list and the extended one.
for(const order of [nativeOrder,nativeOrder.concat(7)])for(let a=0;a<7;a++)for(let b=0;b<7;b++){
  if(a===b)continue;
  const h=new Harness(order.map(i=>i===7?0:15),order.indexOf(a),{order,stepDelay:2});
  pick(h,b);
  const d=Math.abs(order.indexOf(a)-order.indexOf(b));
  assert.equal(h.steps.length,Math.min(d,order.length-d));
  assert.equal(h.equippedIcon,icons[b]);assert.deepEqual(h.weaponRequests,[]);tests++;
}
// The menu can reach the requested label before the real inventory update.
// Simulate actual results separately, including the five wrong HUD updates.
class DelayedResult extends Harness {
  constructor(from,fps,actual,lag,extra={}){
    super(stockCounts,nativeOrder.indexOf(from),{order:nativeOrder,frameMs:1000/fps,
      stepDelay:Math.ceil(.09*fps),...extra});
    this.applied=actual;this.lag=lag;this.lastReal=this.hudIcon;
  }
  run(id){
    if(this.g===W&&id){
      const e=W[id].msg_rtti;
      if(e==='QuickSelectSelectRequestEvt')assert.equal(this.c.qActive,0);
      if(e==='QuickSelectCloseRequestEvt'&&this.c.qPending&&this.changedAmmo){
        const reported=this.a.m_SelectedIndex,first=this.opens===1;
        this.out.push(reported);this.changedAmmo=false;
        this.equippedIcon=this.lastReal;
        const next=first||this.opts.alwaysWrong?nativeOrder.indexOf(this.applied):reported;
        this.after(this.lag,()=>{this.chooseExternal(next);this.lastReal=this.hudIcon;});
      }
    }
    super.run(id);
  }
}
for(const fps of [30,60,144,240])for(const [frame,from,goal,actual,lag] of recorded86){
  const h=new DelayedResult(from,fps,actual,Math.ceil(fps*lag/60));
  pick(h,goal);
  assert.equal(h.c.qChecking,1);assert.equal(h.hudIcon,icons[from]);
  assert.equal(h.ui['quiverCommit.Visible'],0);
  waitMs(h,1700);
  assert.equal(h.opens,goal===actual?1:2,JSON.stringify({frame,fps}));
  assert.equal(h.hudIcon,icons[goal],JSON.stringify({frame,fps}));
  assert.equal(h.c.qActive,0);assert.equal(h.c.qChecking,0);
  assert.deepEqual(h.weaponRequests,[]);assert.equal(h.animations,0);
  assert.deepEqual(h.out.map(i=>nativeOrder[i]),goal===actual?[goal]:[goal,goal]);tests++;
}
// With long asynchronous steps the final response falls beyond the
// soft budget. Never close while that last event is still being processed.
for(const fps of [30,60,144,240]){
  const h=new Harness([...stockCounts,20],0,{frameMs:1000/fps,stepDelay:Math.floor(fps*.42)});
  pick(h,4);
  assert.equal(h.steps.length,4);assert.equal(h.delayed.length,0);
  assert.equal(h.hudIcon,icons[4]);assert.ok(h.c.qElapsed>1.65);tests++;
}
for(const reason of ['tap','esc','3','otherBow','lostBow','hud','missing','late','same','transient','permanent','outOfStock']){
  const h=new DelayedResult(0,60,reason==='same'?0:4,reason==='late'?65:16,{alwaysWrong:reason==='permanent'});
  pick(h,5);waitMs(h,275);
  if(reason==='tap')h.tap();
  if(reason==='esc')h.run(108);
  if(reason==='3'){h.value[40]=1;h.run(40);h.value[40]=0;h.run(40);}
  if(reason==='otherBow')h.d.m_EquippedElemIndex=0;
  if(reason==='lostBow')h.bow=false;
  if(reason==='hud')h.hud=0;
  if(reason==='missing')h.opts.noIcon=true;
  if(reason==='transient')h.after(2,()=>h.chooseExternal(nativeOrder.indexOf(5)));
  if(reason==='outOfStock')h.items[nativeOrder.indexOf(5)].m_ItemCount=0;
  waitMs(h,2100);
  assert.equal(h.c.qChecking,0);assert.equal(h.c.qActive,0);
  // A stale original icon allows one inspection. A late HUD with a menu
  // already at the target must not advance, even during that inspection.
  assert.equal(h.opens,['permanent','3','outOfStock','same','late'].includes(reason)?2:1,reason);
  assert.equal(h.weaponRequests.length,reason==='3'?1:0,reason);
  if(reason==='same'){
    assert.deepEqual(h.steps,[-1,-1]);assert.equal(h.hudIcon,icons[5]);
  }else if(reason!=='permanent')assert.deepEqual(h.steps,[-1],reason);
  tests++;
}
for(const reason of ['lostFocus','timeout','newGesture','differentSlot','staleStrip','temporarilyBusy']){
  const h=new Harness(stockCounts,0,{order:nativeOrder});
  h.start();aimAt(h,4);h.key(0);
  for(let f=0;f<10&&!h.steps.length;f++)h.tick();
  assert.deepEqual(h.steps,[1]);
  if(reason==='timeout')h.opts.ignore=true;
  else h.d.m_FocusedElemIndex=0;
  h.finish();
  assert.equal(h.c.qChecking,1);assert.equal(h.hudIcon,icons[1]);
  h.opts.ignore=false;
  if(reason==='newGesture'){
    h.start();aimAt(h,0);h.release();
  }
  if(reason==='differentSlot')h.d.m_EquippedElemIndex=3;
  if(reason==='staleStrip')h.a.m_SelectedIndex=2;
  if(reason==='temporarilyBusy'){
    h.d.m_AllowOpen=0;waitMs(h,310);assert.equal(h.opens,1);h.d.m_AllowOpen=1;
  }
  waitMs(h,1600);
  const expected={newGesture:0,differentSlot:1,staleStrip:1}[reason]??4;
  assert.equal(h.hudIcon,icons[expected],reason);
  assert.equal(h.opens,reason==='differentSlot'?1:2,reason);
  assert.equal(h.c.qChecking,0);assert.equal(h.c.qActive,0);
  assert.deepEqual(h.weaponRequests,[]);tests++;
}
// The game can acknowledge all Q/E steps and then retain the original type.
// Simulate that rollback separately from a HUD that is just slow to repaint.
for(const fps of [30,60,144,240])for(let from=0;from<7;from++)for(let to=0;to<7;to++){
  if(from===to)continue;
  const h=new DelayedResult(from,fps,from,Math.ceil(.28*fps));
  pick(h,to);waitMs(h,425);
  assert.equal(h.opens,1);assert.equal(h.hudIcon,icons[from]);
  assert.equal(h.ui['quiverCommit.Visible'],0);assert.ok(!drawLocked(h));
  waitMs(h,1750);
  assert.equal(h.opens,2);assert.equal(h.hudIcon,icons[to]);
  assert.deepEqual(h.out.map(i=>nativeOrder[i]),[to,to]);
  assert.equal(h.c.qChecking,0);assert.equal(h.c.qActive,0);
  assert.deepEqual(h.weaponRequests,[]);tests++;
}
for(const fps of [30,60,144,240]){
  for(const ms of [100,320,460,510,640,1050]){
    const h=new DelayedResult(0,fps,5,Math.ceil(ms*fps/1000));
    pick(h,5);waitMs(h,1500);
    assert.equal(h.hudIcon,icons[5]);assert.deepEqual(h.steps,[-1]);
    assert.deepEqual(h.out,[nativeOrder.indexOf(5)]);
    assert.ok(h.opens<=2);assert.equal(h.c.qActive,0);tests++;
  }
  // Fast controller replies must not result in two commands on adjacent
  // high-FPS ticks or an immediate close while the last command is pending.
  const h=new Harness(stockCounts,0,{frameMs:1000/fps});
  h.start();aimAt(h,3);h.key(0);
  const sent=[];
  while(h.c.qActive&&h.frameNumber<fps*2){
    assert.ok(drawLocked(h),'An early draw could interrupt the change');
    const before=h.steps.length;h.tick();
    if(h.steps.length>before)sent.push(h.frameNumber);
  }
  assert.equal(sent.length,3);assert.equal(h.hudIcon,icons[3]);assert.ok(!drawLocked(h));
  for(let i=1;i<sent.length;i++)assert.ok((sent[i]-sent[i-1])/fps>=.040);
  assert.ok((h.closedAt-sent.at(-1))/fps>=.060);tests++;
}
for(const mode of ['stuck','busy','callback','ignored','dry','draw','newDraw','targetArrived','stale','manual','lateHUD','swappedBow']){
  const h=new Harness(stockCounts,0,{order:nativeOrder,ignore:true});
  h.start();aimAt(h,5);
  if(mode==='lateHUD'||mode==='swappedBow'){
    h.opts.ignore=false;h.chooseExternal(1);
    if(mode==='swappedBow')h.d.m_EquippedElemIndex=0;
    h.release();waitMs(h,1400);
    assert.equal(h.hudIcon,icons[mode==='swappedBow'?1:5]);
    assert.equal(h.opens,mode==='swappedBow'?0:1);tests++;continue;
  }
  h.key(0);
  for(let i=0;i<8&&!h.steps.length;i++)h.tick();
  assert.deepEqual(h.steps,[-1]);
  if(mode==='busy'||mode==='callback'){
    h.d.m_AllowOpen=0;
    if(mode==='callback')h.run(27);
    h.tick();h.d.m_AllowOpen=1;h.run(27);
  }
  h.finish();assert.equal(h.c.qChecking,1);
  if(mode!=='stuck')h.opts.ignore=false;
  if(mode==='dry')h.items[nativeOrder.indexOf(5)].m_ItemCount=0;
  if(mode==='draw')h.actions._ACTION_GUI_MOUSE_LMB=1;
  if(mode==='stale')h.a.m_SelectedIndex=nativeOrder.indexOf(4);
  if(mode==='manual'){h.start();aimAt(h,2);h.release();}
  if(mode==='targetArrived'||mode==='newDraw'){
    for(let i=0;i<45&&h.opens===1;i++)h.tick();
    assert.equal(h.opens,2);assert.equal(h.c.qSteps,0);
    if(mode==='targetArrived')h.chooseExternal(nativeOrder.indexOf(5));
    else h.actions._ACTION_GUI_MOUSE_LMB=1;
  }
  waitMs(h,2600);
  const changed=['busy','callback','ignored'].includes(mode);
  assert.equal(h.hudIcon,icons[mode==='manual'?2:changed||mode==='targetArrived'?5:0],mode);
  assert.equal(h.opens,mode==='draw'?1:2,mode);
  if(mode!=='manual')assert.deepEqual(h.steps,changed||mode==='stuck'?[-1,-1]:[-1],mode);
  assert.equal(h.c.qChecking,0);assert.equal(h.c.qActive,0);assert.ok(!drawLocked(h));
  assert.deepEqual(h.weaponRequests,[]);tests++;
}
// A busy weapon wheel can revoke readiness through stock callback #27 at
// any point, including the gap *before* the first change event. Drive the
// generated graph with continuously held movement and independently timed
// menu, reticle, HUD icon and inventory updates.
function runner(fps=60){
  const h=new Harness(stockCounts,0,{order:nativeOrder,frameMs:1000/fps,stepDelay:3});
  h.actions={_ACTION_MOVE_FORWARD:1,_ACTION_SPRINT_TOGGLE:1,_ACTION_GUI_NAV_UP:1};
  h.start();aimAt(h,2);
  return h;
}
function setReady(h,ready){h.d.m_AllowOpen=+ready;h.run(27);}
function assertFree(h){
  for(const name of ['quiver','quiverCommit','quiverDrawLock'])assert.equal(h.ui[name+'.Visible']??0,0,name);
  assert.deepEqual(h.cursorFlags,{m_PcCursorEnabled:0,m_ShowPCCursor:0});
  assert.equal(h.c.qCursorLease,0);assert.equal(h.c.qActive,0);assert.equal(h.c.qPending,0);
  assert.equal(h.d.m_ShouldBeVisible,0);
}
function finished(h){
  assertFree(h);assert.equal(h.c.qChecking,0);assert.equal(h.c.qQueued,0);
  assert.ok(h.opens<=2);assert.equal(h.animations,0);assert.deepEqual(h.weaponRequests,[]);
}
for(const fps of [30,60,144,240]){
  for(const busyMs of [100,500,950])for(const when of ['hold','release','firstTick','secondTick','icon','reticle','duringStep']){
    const h=runner(fps);
    if(when==='hold'||when==='release')setReady(h,false);
    if(when==='hold'){h.tick();assert.equal(h.ui['quiver.Visible'],1);}
    if(when==='icon')h.opts.noIcon=true;
    if(when==='reticle')h.reticle='None';
    h.key(0);
    if(when==='secondTick'||when==='duringStep')h.tick();
    if(when==='duringStep'){h.tick();assert.deepEqual(h.steps,[-1]);}
    if(['firstTick','secondTick','duringStep'].includes(when))setReady(h,false);
    const issued=h.steps.length,opened=h.opens;
    assertFree(h);waitMs(h,busyMs);assertFree(h);
    assert.equal(h.c.qRequested,2);assert.equal(h.steps.length,issued);assert.equal(h.opens,opened);
    h.reticle=undefined;h.opts.noIcon=false;
    if(!h.d.m_AllowOpen)setReady(h,true);
    waitMs(h,1100);
    assert.equal(h.hudIcon,icons[2],JSON.stringify({when,fps,busyMs}));
    assert.equal(h.opens,opened+1);assert.deepEqual(h.steps,[-1,-1,-1]);
    assert.equal(h.actions._ACTION_MOVE_FORWARD,1);finished(h);tests++;
  }
  for(const reason of ['laterMenu','laterRows','partialRows','flapping','lateSuccess','flash','verificationBusy']){
    const h=runner(fps);
    if(reason==='flapping'||reason==='lateSuccess')setReady(h,false);
    h.key(0);
    if(reason==='laterMenu'){h.d.m_ShouldBeVisible=0;h.run(23);}
    if(reason==='laterRows'){h.d.m_AmmoSwitch=null;h.after(Math.ceil(fps*.7),()=>{h.d.m_AmmoSwitch=h.a});}
    if(reason==='partialRows'){
      h.a.m_AmmoItems=h.items.slice(0,2);
      h.after(Math.ceil(fps*.07),()=>{h.a.m_AmmoItems=h.items;});
    }
    if(reason==='lateSuccess'){
      h.chooseExternal(nativeOrder.indexOf(2));setReady(h,true);h.tick();
      assert.equal(h.opens,0);assert.deepEqual(h.steps,[]);finished(h);tests++;continue;
    }
    if(reason==='flapping'){
      for(let j=0;j<4;j++){
        setReady(h,true);waitMs(h,35);setReady(h,false);h.tick();
        assertFree(h);assert.equal(h.opens,0);
      }
      setReady(h,true);
    }
    if(reason==='verificationBusy'||reason==='flash'){
      h.finish();
      if(reason==='flash')h.tick();
      h.chooseExternal(0);
      if(reason==='verificationBusy'){setReady(h,false);waitMs(h,960);setReady(h,true);}
    }
    waitMs(h,2200);finished(h);
    assert.equal(h.hudIcon,icons[2],reason);
    assert.equal(h.opens,['laterMenu','laterRows','flash','verificationBusy'].includes(reason)?2:1,reason);
    tests++;
  }
}
for(const mode of ['esc','tap','draw','3','bow','slot','sameSlotItem','hud','manual','timeout','outOfStock','changedArrow','retryBusy']){
  const h=runner();setReady(h,false);h.key(0);assertFree(h);assert.equal(h.c.qQueued,1);
  if(mode==='esc')h.run(108);
  if(mode==='tap'){h.key(1);h.key(0);}
  if(mode==='draw')h.actions._ACTION_GUI_MOUSE_LMB=1;
  if(mode==='3'){h.value[40]=1;h.run(40);h.value[40]=0;h.run(40);}
  if(mode==='bow')h.bow=false;
  if(mode==='slot')h.d.m_EquippedElemIndex=0;
  if(mode==='sameSlotItem')h.weaponIcon='another_bow';
  if(mode==='hud')h.hud=0;
  if(mode==='changedArrow')h.chooseExternal(1);
  if(mode==='outOfStock')h.items[nativeOrder.indexOf(2)].m_ItemCount=0;
  waitMs(h,mode==='timeout'?2050:120);
  h.bow=true;h.weaponIcon=undefined;h.d.m_EquippedElemIndex=2;h.hud=1;
  h.actions._ACTION_GUI_MOUSE_LMB=0;setReady(h,true);
  if(mode==='manual'){h.start();aimAt(h,5);h.release();}
  if(mode==='retryBusy'){
    for(let i=1;i<=2;i++){
      for(let n=0;n<12&&h.opens<i;n++)h.tick();
      assert.equal(h.opens,i);setReady(h,false);h.tick();setReady(h,true);
    }
  }
  waitMs(h,2250);finished(h);
  assert.equal(h.hudIcon,icons[mode==='manual'?5:mode==='changedArrow'?1:0],mode);
  assert.equal(h.opens,mode==='retryBusy'?2:['manual','outOfStock'].includes(mode)?1:0,mode);
  assert.deepEqual(h.steps,mode==='manual'?[-1]:[],mode);tests++;
}
console.log('PASS',hotkey,tests,'scenarios,',frames,'simulated frames. Rendering and game input require an in-game check.');
