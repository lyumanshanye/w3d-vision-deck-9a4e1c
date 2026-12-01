export const PARTS = {
  carCab: ['Glass car cab', 'Car', 'Panoramic lift car: laminated safety-glass walls in a stainless frame, lit ceiling, stone floor and handrail. Riders see straight out through the hoistway glazing into the street and the cut-away apartments.'],
  sling: ['Car sling / platform', 'Car', 'The steel sling carries the cab: safety plank under the floor, four corner posts, crosshead on top with the rope-hitch plates, and the mounting points for guide rollers and safety gear.'],
  carDoors: ['Car doors', 'Doors', 'Two-panel centre-opening car doors with vision panels, driven by a door operator on the car top. They carry the door shoe that runs in the sill groove and the door-electric contact in the safety chain.'],
  landingDoors: ['Landing doors', 'Doors', 'Two-panel centre-opening landing (hoistway) doors at every floor, in stainless steel with vision panels. Each panel set is locked by a hoistway-door interlock that only the car door cam releases in the door zone.'],
  doorOperator: ['Door operator', 'Doors', 'Belt-driven door machine on the car crosshead. It opens and closes the car doors and, through the car-door cam, drives the landing doors at the same time.'],
  cop: ['Car operating panel (COP)', 'Controls', 'Buttons for every landing plus door-open / door-close and alarm. Registered car calls stay lit until the stop is served. Press them in the 3D scene or on the panel at the right.'],
  hallStation: ['Landing call station', 'Controls', 'Up / down call buttons beside each landing door. A registered call lights up and joins the dispatch queue; the car serves it when travelling in that direction.'],
  indicator: ['Position indicator', 'Controls', 'Shows the car position and travel direction — above each landing door and above the car door inside the cab.'],
  rails: ['Guide rails', 'Guidance', 'Machined T-profile steel rails bolted to the hoistway wall on brackets every ~2.5 m. Car and counterweight run on them; they also carry the safety-gear braking loads.'],
  rollers: ['Roller guide shoes', 'Guidance', 'Three-roller guide heads at the top and bottom of the car sling keep the cab centred on the rail with a soft, quiet ride.'],
  ropes: ['Hoist ropes', 'Drive', 'Four steel hoist ropes, 1:1 roping. They leave the drive sheave grooves, one end hitched to the car crosshead, the other to the counterweight — traction is pure friction in the sheave grooves.'],
  sheave: ['Drive sheave', 'Drive', 'Grooved traction sheave. Rope speed equals car speed (1:1 roping), so its rotation directly shows the travel profile: accelerate, cruise, decelerate, level.'],
  machine: ['Drive machine', 'Drive', 'Geared traction machine on the machine-room-less beam frame at the shaft head: AC motor with cooling fins and fan, worm gearbox and brake wheel.'],
  brake: ['Electromechanical brake', 'Safety', 'Spring-applied, electrically released brake on the drive shaft. It holds the car at rest and sets automatically whenever the drive stops or power fails.'],
  cw: ['Counterweight', 'Balance', 'Steel frame filled with cast weights, sized at car tare + ~45% of rated load. It travels opposite to the car so the motor only supplies the imbalance.'],
  cwRails: ['Counterweight rails', 'Guidance', 'A second pair of T-rails with brackets and shoes guiding the counterweight through the hoistway.'],
  gov: ['Overspeed governor', 'Safety', 'Rope-driven centrifugal governor at the shaft head. If the car exceeds ~115% of rated speed it trips: first the electrical switch, then it grips the governor rope to wedge the car safety gear onto the rails.'],
  govRope: ['Governor rope & safety gear', 'Safety', 'Endless governor rope looped over the governor and the pit tension sheave, clamped to the car safety-gear lever. Progressive safety gear wedges sit at the bottom of the sling, ready to grip the rails.'],
  tension: ['Governor tension sheave', 'Safety', 'Free-running pulley with a tension weight in the pit; it keeps the governor rope taut so the rope cannot slip when the governor trips.'],
  buffers: ['Pit buffers', 'Safety', 'Hydraulic buffers under the car and the counterweight: the last line of defence if a run-by drives either mass below the lowest landing.'],
  cable: ['Travelling cable', 'Car', 'Flexible travelling cable hangs in a loop from the hoistway junction box to the car, feeding power, controls and door signals to the moving cab.'],
  controller: ['Drive controller', 'Controls', 'VVVF inverter cabinet on the hoistway wall: it generates the S-curve speed profile, closes the position loop and levels the car to ±5 mm at each landing.'],
  hoistway: ['Hoistway', 'Building', 'Glazed hoistway projecting from the facade: steel mullions with laminated glass on the street side, concrete on the core side, pit below and machine beams above.'],
  glazing: ['Hoistway glazing', 'Building', 'Laminated safety glass in a steel mullion grid. It makes the shaft a panoramic lift: riders watch the street, observers watch the machinery.'],
  pit: ['Pit', 'Building', 'Pit below the lowest landing with buffers, governor tension sheave, rail bases, ladder and pit stop switch. Depth gives the car and counterweight bottom clearances.'],
  beams: ['Machine support beams', 'Building', 'Steel beams across the shaft head carrying machine, sheave, governor and the service platform with guard rail.'],
  lobby: ['Entrance lobby', 'Building', 'Ground-floor lobby: reception, seating and the main lift landing behind the glazed entrance.'],
  liftlobby: ['Lift lobby', 'Building', 'Landing area in front of the lift doors with the hall station and position indicator.'],
  corridor: ['Access corridor', 'Building', 'Double-loaded corridor serving the apartments on this floor; ceiling light strips and apartment entrance doors.'],
  core: ['Stair core', 'Building', 'Protected switchback stair — the means of escape beside the lift well.'],
  apt: ['Apartment', 'Building', 'Studio apartment: living/sleeping space, kitchen run, bathroom pod and windows to the facade. Furnished from the Kenney furniture kit.'],
};
export function partInfo(id) {
  if (PARTS[id]) return PARTS[id];
  for (const k of Object.keys(PARTS)) if (id.startsWith(k)) return PARTS[k];
  return ['Component', 'System', 'A part of the elevator installation.'];
}
