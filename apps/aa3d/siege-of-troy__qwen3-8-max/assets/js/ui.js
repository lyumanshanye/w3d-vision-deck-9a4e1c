// HUD wiring + the archaeology / epic-tradition notes.
export const INFO = {
  arch: [
    ['a','Which Troy is this?', 'The citadel shown is <b>Troy VIIa</b> (c. 1300–1180 BC) standing on the fortification built in <b>Troy VI</b> (c. 1750–1300 BC). VIIa reused the VI walls, packed houses against them, and ended in fire and violence c. 1180 BC — the destruction layer most often matched to the war in the epics.'],
    ['a','The wall', 'Excavated limestone circuit with strongly <b>battered (sloping) faces</b>, 4–5 m thick, surviving 4–9 m high, with square bastions/towers, gated ramps and a wall-walk. Modelled height ≈ 8.5 m of stone plus parapet on the tell.'],
    ['a','The tell', 'Hisarlık is an artificial mound of superimposed towns (Troy I–IX). The citadel floor here stands ~20 m over the plain, with terraces, megaron halls and stone houses (cf. Houses VI F / VI H).'],
    ['a','Lower town & ditch', 'Survey and excavation (Korfmann, 1988–94) found a <b>rock-cut ditch</b> ~4 m wide and 1.5–2 m deep about 400 m from the citadel: the outer defence of a lower town of roughly 20–30 hectares. The ditch and the spread of houses are modelled; the houses themselves are reconstruction.'],
    ['a','The coast of the time', 'Geoarchaeology (Kraft, Kayan, Rapp) shows a Bronze-Age bay reaching close beneath the tell, fed by the <b>Scamander (Karamenderes)</b> and <b>Simois (Dümrek)</b>. Siltation has since pushed the shore ~6 km west. Here the waterline lies ~0.8 km from the citadel, with the ship-station on its beach.'],
    ['a','Arms & armour', 'Boar’s-tusk helmets (finds at Knossos, Mycenae, Dendra), the Dendra bronze panoply, figure-of-eight and tower shields (Tiryns, Pylos frescoes), leaf-headed bronze spearheads, composite bows and two-wheeled chariots (Linear B tablets, Tiryns krater) are all evidenced in the Aegean Late Bronze Age. Troy’s own layers yield bronze weapons and an Anatolian seal — the city stood between both worlds.'],
    ['a','Destruction', 'Troy VIIa ends with burned buildings, scattered weapons and unburied dead: warfare is archaeologically visible, though its scale and attackers are not named by the ground.']
  ],
  epic: [
    ['e','The Scaean Gate', 'Homer’s gate facing the plain and the Achaean camp, scene of Hector’s farewells and the duel with Achilles. Our west gate carries the name; the excavated gates are unlabelled in reality.'],
    ['e','The Achaean camp', 'Iliad: ships hauled up in rows on the shore, crews quartered ashore, a wall and ditch thrown up before them (Iliad XII). The 1,186 ships of the Catalogue are poetry; the rows here are a fraction.'],
    ['e','The Wooden Horse', 'Absent from the Iliad’s action: told in Odyssey VIII & XI, the lost Iliou Persis and Virgil (Aeneid II). Epeius builds it with Athena; Sinon is left behind; the Trojans debate burning, piercing or dedicating it, then draw it inside — in some versions through a breach in the wall. At night the hidden men (Odysseus, Menelaus and companions) open the gates.'],
    ['e','The sack', 'The fleet returns from Tenedos by night; fire runs through the town; the last stand is at the palace (Aeneid II). The night phase follows this order.'],
    ['e','Numbers', 'Army sizes, the ten-year timetable and the horse’s cargo (30–50 men in later tellings) are epic invention. Counts on screen are symbolic, not Herodotean arithmetic.']
  ],
  story: [
    `<h3>I · Battle at the walls</h3><p>The tenth year. The Achaean spear-wall moves out from the ship-station across the plain of the Scamander; Cretan bows and the towers of Ilion trade arrows over the dead ground; the Scaean Gate opens and a Trojan sally — chariots and spear-men — meets the bronze in the open.</p><p><span class="tag b">BOTH</span>Wall, gates, towers, ditch, coast: excavated. The battle order is epic.</p>`,
    `<h3>II · The long siege</h3><p>Between battles the war becomes a place: a town of huts and beached hulls on the shore, watches on the palisade, foragers at the river, herds beyond the Trojan ditch, smoke from both sides’ fires at dusk.</p><p><span class="tag a">ARCH</span>The lower town and ditch make a siege of territory, not of a single castle — as the survey of Hisarlık suggests.</p>`,
    `<h3>III · The Horse and the empty beach</h3><p>The fleet stands out to Tenedos; the camp smoulders. On the plain a great horse of planks stands with one bound man beside it, while the town watches from the wall-walk and argues what to do with it.</p><p><span class="tag e">EPIC</span>The horse, Sinon and the debate are epic tradition; nothing of them survives in the ground.</p>`,
    `<h3>IV · The Horse is taken inside</h3><p>Ropes over the shoulders of the town, garlands and torches: the wall is opened toward the plain and the horse comes up the tell on its cradle as the light goes. Ilion celebrates its own doom.</p><p><span class="tag e">EPIC</span>Some versions breach the wall or widen a gate for it — the breach you see is that story, not an excavated one.</p>`,
    `<h3>V · Night: the Horse opens</h3><p>The hatch swings; the men inside drop down and unbar the gates; signal fires answer the fleet returning from Tenedos, and the town burns street by street to the palace court.</p><p><span class="tag b">BOTH</span>A burned Troy VIIa is in the soil; the manner of its fall is the poets’.</p>`
  ]
};

export function buildUI(o){
  const { state, PHASES, setPhase, setView, hourInput } = o;
  const wrap = document.getElementById('phaseBtns');
  PHASES.forEach((p,i)=>{
    const b = document.createElement('button');
    b.className='pbtn'; b.dataset.i=i;
    b.innerHTML = `<span class="k">${p.num}</span>${p.title.split('· ')[1]}`;
    b.title = p.desc;
    b.onclick = ()=>{ setPhase(i); };
    wrap.appendChild(b);
  });
  const play = document.getElementById('btnPlay');
  play.onclick = ()=>{ state.playing=!state.playing; play.textContent = state.playing?'❚ pause':'► play'; play.classList.toggle('on', state.playing); o.onPlay(state.playing); };
  const speeds=[0.5,1,2,4]; let si=1;
  const sp = document.getElementById('btnSpeed');
  sp.onclick = ()=>{ si=(si+1)%speeds.length; state.speed=speeds[si]; sp.textContent=speeds[si]+'×'; o.onSpeed(speeds[si]); };
  document.getElementById('btnLabels').onclick = (e)=>{ state.labels=!state.labels; e.target.classList.toggle('on', state.labels); o.onLabels(state.labels); };
  document.getElementById('btnShadow').onclick = (e)=>{ state.shadows=!state.shadows; e.target.classList.toggle('on', state.shadows); o.onShadows(state.shadows); };
  document.getElementById('btnHelp').onclick = ()=>{ showTab('keys'); };
  for(const b of document.querySelectorAll('.vbtn')) b.onclick = ()=> setView(b.dataset.v);
  hourInput.addEventListener('input', ()=> o.onHour(parseFloat(hourInput.value)));

  const body = document.getElementById('infoBody');
  let tab='story';
  function render(){
    for(const t of document.querySelectorAll('#hud-right .tab')) t.classList.toggle('on', t.dataset.t===tab);
    if(tab==='story'){ body.innerHTML = INFO.story[state.phaseIdx||0]; }
    else if(tab==='keys'){
      body.innerHTML = `<h3>Controls</h3><ul>
        <li><b>drag</b> orbit · <b>wheel</b> zoom · <b>right-drag</b> pan</li>
        <li><b>1…5</b> phases of the siege</li>
        <li><b>V</b> cycle views (walls / plain / camp / above / free)</li>
        <li><b>[ ]</b> hour of day · slider below</li>
        <li><b>space</b> pause · <b>L</b> labels</li>
        <li>click once anywhere to take keyboard focus</li></ul>
        <h3>Reading the scene</h3><p>Green tags = excavated evidence at Hisarlık and in the Troad. Red tags = epic tradition (Iliad, Odyssey, Aeneid, lost cycle). Amber = where both meet.</p>`;
    }
    else {
      const rows = INFO[tab].map(r=>`<p><span class="tag ${r[0]}">${r[0]==='a'?'ARCH':r[0]==='e'?'EPIC':'BOTH'}</span><b style="color:#e6cf8f">${r[1]}.</b> ${r[2]}</p>`).join('');
      body.innerHTML = (tab==='arch'
        ? '<h3>Hisarlık, phase VI–VIIa</h3>' : '<h3>The poets’ siege</h3>') + rows;
    }
  }
  function showTab(t){ tab=t; render(); }
  for(const t of document.querySelectorAll('#hud-right .tab')) t.onclick = ()=> showTab(t.dataset.t);
  window.__uiSetStory = (i)=>{ state.phaseIdx=i; if(tab==='story') render(); };
  render();
}
