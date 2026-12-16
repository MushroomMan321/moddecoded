/* Colossal Reactors: the blocks its Reactor Builder and Turbine Builder place for a calculator design (their Website
   pattern, which reads the design code), as a structure for mdSchematic.bgTemplate. Read from the 26.1.2-2.6.0.1.1 jar:
     reactor/ReactorBuildLogic   tickFrame, tickRodControllers, tickRods, tickLiquids, tickHeatSinks
     turbine/TurbineBuildLogic   tickFrame, tickClosureDeck, tickRodControllers, tickRods, tickBlades, tickCoils
   Usage:
     mdColossal.reactor(d, extras)  d: {X, Y, Z exterior; cells: x*(Z-2)+z -> "rod" or a heat sink id; coolant}
     mdColossal.turbine(d, extras)  d: {X, Y, Z; rods: inside cells x*(Z-2)+z; coil, rodCoil (null = coil): coil ids;
                                       blades: one grid per rod layer, bottom first, as the turbine calculator's
                                       bladeLayer returns it in Turbine Builder mode (-1 air, -2 rod, else the cell of
                                       the rod that placed the blade)}. The coil zone is every layer above the deck.
     extras: also the controller and ports, which neither Builder places: ports in the +X wall (bottom row first,
             nearest the middle), the controller outside the +Z face facing away from it, as the calculators draw them.
   Both return {size, palette, blocks}: x east, y up, z south, the casing's north-west bottom corner at 0,0,0, the same
   axes as the calculators' grids (the Builders lay rx along x and rz along z). */
(function(){
"use strict";
const CR="colossal_reactors:";
// Heat sinks and coils are tags; a Builder places whichever matching block it is given. The template names one:
// vanilla's where vanilla has one, else FTB Materials' (FTB Evolution 2 unifies these tags to it and hides Colossal's
// own graphite and stainless steel blocks), FTB Armory's, or the exact block the recipe names. Fluids are their source
// block (tickLiquids: Fluid.defaultFluidState().createLegacyBlock()). null: no block to name; the cell stays air.
const fluid=Name=>({Name,Properties:{level:"0"}});
const SINK_BLOCKS={
  water:fluid("minecraft:water"), gold:"minecraft:gold_block", ruby:"ftbmaterials:ruby_block", sapphire:"ftbmaterials:sapphire_block",
  diamond:"minecraft:diamond_block", emerald:"minecraft:emerald_block", peridot:null, netherite:"minecraft:netherite_block",
  graphite:"ftbmaterials:graphite_block", ice:"minecraft:packed_ice", ender_goo:fluid(CR+"ender_goo"),
  industrial_coolant:fluid("ftb:industrial_coolant"), gelid_breezium:fluid(CR+"gelid_breezium"),
  adamantite:"ftbarmory:adamantite_block", aeternium:"ftbarmory:aeternium_block", aurichalcum:"ftbarmory:aurichalcum_block",
};
const COIL_BLOCKS={
  graphite:"ftbmaterials:graphite_block", iron:"minecraft:iron_block", lapis:"minecraft:lapis_block", tin:"ftbmaterials:tin_block",
  nickel:"ftbmaterials:nickel_block", aluminum:"ftbmaterials:aluminum_block", copper:"minecraft:copper_block",
  redstone:"minecraft:redstone_block", bronze:"ftbmaterials:bronze_block", steel:"ftbmaterials:steel_block",
  constantan:"ftbmaterials:constantan_block", silver:"ftbmaterials:silver_block", gold:"minecraft:gold_block",
  electrum:"ftbmaterials:electrum_block", stainless:"ftbmaterials:stainless_steel_block", netherite:"minecraft:netherite_block",
  crying:"minecraft:crying_obsidian", adamantite:"ftb:adamantite_turbine_coil", aeternium:"ftb:aeternium_turbine_coil",
  aurichalcum:"ftb:aurichalcum_turbine_coil",
};
const st=b=>typeof b==="string"?{Name:b}:b;

function builder(size){
  const palette=[], pidx={}, cells=new Map();
  const pal=s=>{ const k=JSON.stringify(s); return pidx[k]??(pidx[k]=palette.push(s)-1); };
  return {
    set:(x,y,z,s)=>{ if(s) cells.set(x+","+y+","+z,pal(st(s))); },
    done:()=>({size, palette, blocks:[...cells].map(([k,state])=>({pos:k.split(",").map(Number),state}))}),
  };
}
const edge=(x,y,z,X,Y,Z)=>(x===0||x===X-1)+(y===0||y===Y-1)+(z===0||z===Z-1);   // walls this cell is on
// shell: casing where casingAt(x,y,z) says so (edges and corners, plus each Builder's own faces), glass on the rest.
// Neither Builder is told to leave the top open by a design (openTop defaults to false), so the box is closed.
function frame(b,X,Y,Z,casing,glass,casingAt,skip){
  for(let y=0;y<Y;y++)for(let x=0;x<X;x++)for(let z=0;z<Z;z++){ const n=edge(x,y,z,X,Y,Z);
    if(n&&!(skip&&skip(x,y,z))) b.set(x,y,z,n>=2||casingAt(x,y,z)?casing:glass); }
}
// ports and controller, as the calculators place them (neither Builder does)
function addExtras(b,X,Y,Z,ports,controller){
  const wall=[]; for(let y=1;y<Y-1;y++) for(let z=1;z<Z-1;z++) wall.push([y,z]);
  wall.sort((a,c)=>a[0]-c[0]||Math.abs(a[1]-(Z-1)/2)-Math.abs(c[1]-(Z-1)/2));
  ports.forEach((p,i)=>{ if(wall[i]) b.set(X-1,wall[i][0],wall[i][1],p); });
  // ReactorControllerBlock / TurbineControllerBlock: the block behind the controller (opposite its facing) is where
  // validation starts, so a controller on the +Z side faces south
  b.set(Math.floor((X-1)/2),Math.max(1,Math.floor((Y-1)/2)),Z,controller);
}

/* Reactor Builder, Website pattern (RodPatternLogic pattern 0, mode 1: the rod space is the whole inside).
   tickFrame: every outside cell but the rod controllers' roof cells; casing on edges, corners and the whole floor and
   roof (preferCasing = isEdgeOrCorner || top or bottom face), glass on the four side faces. tickRodControllers: a Rod
   Controller in the roof over each "rod" column; tickRods: Reactor Rods (fill=0) under it, floor to roof. tickLiquids /
   tickHeatSinks: every other non-air column gets its heat sink on every inside layer, fluids as source blocks. */
function reactor(d,extras){
  const {X,Y,Z}=d, iz=Z-2, col=(x,z)=>x>0&&z>0&&x<X-1&&z<Z-1?d.cells[(x-1)*iz+(z-1)]:null;
  const b=builder([X,Y,Z+(extras?1:0)]);
  frame(b,X,Y,Z,CR+"reactor_casing",CR+"reactor_glass",(x,y)=>y===0||y===Y-1,(x,y,z)=>y===Y-1&&col(x,z)==="rod");
  for(let x=1;x<X-1;x++)for(let z=1;z<Z-1;z++){ const c=col(x,z);
    if(c==="rod"){ b.set(x,Y-1,z,CR+"rod_controller"); for(let y=1;y<Y-1;y++) b.set(x,y,z,{Name:CR+"reactor_rod",Properties:{fill:"0"}}); }
    else if(c&&c!=="air"){ const s=SINK_BLOCKS[c]; for(let y=1;y<Y-1;y++) b.set(x,y,z,s); } }
  if(extras) addExtras(b,X,Y,Z,(d.coolant==="water"?[]:[CR+"power_port"]).concat([CR+"resource_port",CR+"resource_port"]),
    {Name:CR+"reactor_controller",Properties:{facing:"south",state:"off"}});
  return b.done();
}

/* Turbine Builder, Website pattern, rotor upright (placement axis down_up, the Builder's default; the code has no
   axis). The inside is rod layers, then the deck, then the coil zone; the coil zone is the layers above the deck.
   tickFrame: casing on edges, corners, floor and roof (isPlacementAxisCapWorld) and the outside ring at the deck's
   height (isClosureShellRingWorld), glass on the rest. tickClosureDeck: casing across the deck but over the rods;
   tickRodControllers: a Turbine Rod Controller facing up there; tickRods: Turbine Rods facing up below it;
   tickBlades: Turbine Blades facing away from the rod that placed them; tickCoils: the rod-column coil over each rod
   (TurbineBuilderMetrics.coilOptionForCrossCell), the zone coil elsewhere, nothing for air. Every coil cell is filled,
   even for a design set to one coil block. */
const DIRS=["north","south","west","east"];
function turbine(d,extras){
  const {X,Y,Z}=d, iw=X-2, id=Z-2, rodLayers=d.blades.length, deck=rodLayers+1, rods=new Set(d.rods);
  const b=builder([X,Y,Z+(extras?1:0)]);
  frame(b,X,Y,Z,CR+"turbine_casing",CR+"turbine_glass",(x,y)=>y===0||y===Y-1||y===deck);
  const rodCoil=d.rodCoil||d.coil;
  for(let x=0;x<iw;x++)for(let z=0;z<id;z++){ const i=x*id+z, rod=rods.has(i);
    b.set(x+1,deck,z+1,rod?{Name:CR+"turbine_rod_controller",Properties:{facing:"up"}}:CR+"turbine_casing");
    const c=rod?rodCoil:d.coil; if(c&&c!=="air") for(let y=deck+1;y<Y-1;y++) b.set(x+1,y,z+1,COIL_BLOCKS[c]); }
  d.blades.forEach((g,t)=>{ for(let i=0;i<iw*id;i++){ const v=g[i]; if(v===-1) continue;
    const x=Math.floor(i/id), z=i%id, ox=Math.floor(v/id), oz=v%id;
    b.set(x+1,t+1,z+1,v===-2?{Name:CR+"turbine_rod",Properties:{facing:"up"}}
      :{Name:CR+"turbine_blade",Properties:{facing:DIRS[x!==ox?(x<ox?2:3):(z<oz?0:1)]}}); } });
  if(extras) addExtras(b,X,Y,Z,[CR+"turbine_power_port",CR+"turbine_resource_port",CR+"turbine_resource_port"],
    {Name:CR+"turbine_controller",Properties:{facing:"south",visual:"off"}});
  return b.done();
}
window.mdColossal={reactor, turbine, SINK_BLOCKS, COIL_BLOCKS};
})();
