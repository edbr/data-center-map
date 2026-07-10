"use client";

import { useEffect, useRef, useState } from "react";
import mapboxgl, { type GeoJSONSource } from "mapbox-gl";

type Row = Record<string, string>;

const COUNTRY: Record<string, [number, number]> = {
  "United States":[-98,39],"United Kingdom":[-2,54],Germany:[10,51],France:[2,46],China:[104,35],Netherlands:[5.3,52.1],Canada:[-106,56],Australia:[134,-25],India:[79,22],Brazil:[-52,-10],Italy:[12.5,42.5],Japan:[138,36],Spain:[-4,40],Indonesia:[118,-2],Switzerland:[8.2,46.8],Sweden:[15,62],Russia:[90,60],Singapore:[103.82,1.35],"South Africa":[24,-29],Malaysia:[102,4],"Hong Kong":[114.17,22.32],Poland:[19,52],Ireland:[-8,53],"New Zealand":[174,-41],Belgium:[4.6,50.8],Austria:[14,47.5],"South Korea":[128,36],Denmark:[10,56],Norway:[8,61],Finland:[26,64],Mexico:[-102,23],Portugal:[-8,39.5],Bulgaria:[25,43],Chile:[-71,-33],Thailand:[101,15],Israel:[35,31.5],"Saudi Arabia":[45,24],Argentina:[-64,-34],Colombia:[-74,4],Romania:[25,46],Turkey:[35,39],Vietnam:[108,16],Nigeria:[8,9],Kenya:[38,1],"Czech Republic":[15.5,49.8],Ghana:[-1.2,7.9],Taiwan:[121,23.7],Cyprus:[33,35],Luxembourg:[6.1,49.8],Latvia:[24.6,57],Greece:[22,39],Pakistan:[69,30],Estonia:[25.5,58.6],Egypt:[30,27],Hungary:[19.5,47],Philippines:[122,12],Lithuania:[24,55],Slovakia:[19.5,48.7],Tanzania:[35,-6],"United Arab Emirates":[54,24],Uganda:[32,1.4],Morocco:[-6,32],"Côte d'Ivoire":[-5.5,7.5],Angola:[18,-12],Mauritius:[57.5,-20.2],Peru:[-75,-9],Malta:[14.4,35.9],Mozambique:[35,-18],"Costa Rica":[-84,10],Cameroon:[12,6],Algeria:[2,28],Slovenia:[15,46],Qatar:[51.2,25.3],Tunisia:[9.5,34],Panama:[-80,9],Zambia:[28,-14],Iran:[53,32],Jordan:[36,31],Senegal:[-14.5,14.5],Croatia:[16,45],Namibia:[17,-22],Oman:[57,21],Bahrain:[50.55,26],Uruguay:[-56,-33],Iceland:[-19,65],Ukraine:[31,49],Puerto_Rico:[-66.5,18.2]
};
const ALIAS: Record<string,string> = {Canadá:"Canada",México:"Mexico","Países Bajos":"Netherlands",Nederland:"Netherlands",España:"Spain",Japón:"Japan",Bélgica:"Belgium",Türkiye:"Turkey",Tailandia:"Thailand",Malasia:"Malaysia",Czechia:"Czech Republic",Grecia:"Greece",România:"Romania",Rumanía:"Romania",Norge:"Norway",Россия:"Russia",Sudáfrica:"South Africa",Sverige:"Sweden",Polska:"Poland",Finlandia:"Finland",Turquía:"Turkey","Republic of Korea":"South Korea",Taiwán:"Taiwan","Việt Nam":"Vietnam"};

function parseCsv(text:string): Row[] {
  const lines=text.trim().split(/\r?\n/), headers=lines[0].split(",");
  return lines.slice(1).map(line=>{ const v:string[]=[], re=/(?:^|,)("(?:[^"]|"")*"|[^,]*)/g; let m; while((m=re.exec(line))) v.push(m[1].replace(/^"|"$/g,"").replace(/""/g,'"')); return Object.fromEntries(headers.map((h,i)=>[h,v[i]??""])); });
}
function escapeHtml(s:string){return s.replace(/[&<>'"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]!));}

export default function DataCenterMap(){
  const el=useRef<HTMLDivElement>(null), mapRef=useRef<mapboxgl.Map|null>(null);
  const [status,setStatus]=useState("Loading data centers…");
  useEffect(()=>{ if(!el.current) return;
    const token=process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
    const fallbackStyle: mapboxgl.StyleSpecification = {
      version: 8,
      sources: {
        osm: {
          type: "raster",
          tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
          tileSize: 256,
          attribution: "© OpenStreetMap contributors",
        },
      },
      layers: [{ id: "osm", type: "raster", source: "osm" }],
    };
    const remoteStyle = token
      ? "mapbox://styles/mapbox/dark-v11"
      : null;
    if (token) mapboxgl.accessToken = token;
    const map=new mapboxgl.Map({container:el.current,style:remoteStyle ?? fallbackStyle,center:[10,18],zoom:3.35,minZoom:1,projection:"equalEarth"});
    mapRef.current=map; map.addControl(new mapboxgl.NavigationControl(),"top-right");
    const resize = () => map.resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(el.current);
    requestAnimationFrame(resize);
    let usingFallback = !remoteStyle;
    map.on("error", event => {
      console.error("Map error:", event.error);
      // A configured Mapbox token can still be invalid, expired, or URL-restricted.
      // Recover instead of leaving the user with an empty canvas.
      if (!usingFallback && !map.isStyleLoaded()) {
        usingFallback = true;
        setStatus("Loading fallback basemap…");
        map.setStyle(fallbackStyle);
      }
    });
    Promise.all([new Promise<void>(r=>map.once("load",()=>r())),fetch("/data/data_center_hybrid.csv").then(r=>{if(!r.ok) throw new Error(`Data request failed: ${r.status}`); return r.text();})]).then(([,text])=>{
      const latest=new Map<string,Row>(); for(const row of parseCsv(text)){const old=latest.get(row.Facility_ID); if(!old||+row.Year>+old.Year) latest.set(row.Facility_ID,row);}
      let skipped=0; const features:GeoJSON.Feature<GeoJSON.Point, Row>[]=[];
      for(const row of latest.values()){const name=ALIAS[row.Country]||row.Country; const latitude=Number(row.Latitude),longitude=Number(row.Longitude); let coordinates:[number,number]; if(Number.isFinite(latitude)&&Number.isFinite(longitude)&&row.Latitude!==""&&row.Longitude!==""){coordinates=[longitude,latitude];}else{const base=COUNTRY[name];if(!base){skipped++;continue;}let h=0;for(const c of row.Facility_ID)h=(h*31+c.charCodeAt(0))>>>0;const a=(h%360)*Math.PI/180,radius=((h>>>9)%100)/100*4;coordinates=[base[0]+Math.cos(a)*radius,base[1]+Math.sin(a)*radius*.55];}features.push({type:"Feature",geometry:{type:"Point",coordinates},properties:{...row,Country:name}});}
      map.addSource("data-centers",{type:"geojson",data:{type:"FeatureCollection",features},cluster:true,clusterRadius:44,clusterMaxZoom:7});
      map.addLayer({id:"clusters",type:"circle",source:"data-centers",filter:["has","point_count"],paint:{"circle-color":["step",["get","point_count"],"#38bdf8",100,"#a78bfa",1000,"#f472b6"],"circle-radius":["step",["get","point_count"],17,100,23,1000,31],"circle-stroke-color":"#fff","circle-stroke-width":2}});
      map.addLayer({id:"cluster-count",type:"symbol",source:"data-centers",filter:["has","point_count"],layout:{"text-field":["get","point_count_abbreviated"],"text-size":12},paint:{"text-color":"#fff"}});
      map.addLayer({id:"facilities",type:"circle",source:"data-centers",filter:["!",["has","point_count"]],paint:{"circle-color":["match",["get","Surrounding_Water_Stress_Tier"],"High","#fb7185","Medium","#fbbf24","Low","#34d399","#94a3b8"],"circle-radius":["interpolate",["linear"],["zoom"],2,3,8,7],"circle-stroke-color":"#fff","circle-stroke-width":1}});
      map.on("click","clusters",e=>{const f=map.queryRenderedFeatures(e.point,{layers:["clusters"]})[0]; const id=f.properties?.cluster_id; const coordinates=(f.geometry as GeoJSON.Point).coordinates as [number,number]; (map.getSource("data-centers") as GeoJSONSource).getClusterExpansionZoom(id,(error,z)=>{if(!error&&z!=null)map.easeTo({center:coordinates,zoom:z});});});
      map.on("click","facilities",e=>{const p=e.features?.[0]?.properties as Row; if(!p)return; new mapboxgl.Popup({offset:10}).setLngLat(e.lngLat).setHTML(`<div class="dc-popup"><b>${escapeHtml(p.Facility_Name)}</b><span>${escapeHtml(p.City)}, ${escapeHtml(p.Country)}</span><hr><span>${escapeHtml(p.Owner_Company)} · ${escapeHtml(p.Facility_Type)}</span><span>${p.Estimated_Capacity_MW} MW · PUE ${p.PUE}</span><span>${escapeHtml(p.Cooling_System_Type)} cooling · ${escapeHtml(p.Surrounding_Water_Stress_Tier)} water stress</span><small>Latest record: ${p.Year}</small></div>`).addTo(map);});
      for(const id of ["clusters","facilities"]) {map.on("mouseenter",id,()=>map.getCanvas().style.cursor="pointer");map.on("mouseleave",id,()=>map.getCanvas().style.cursor="");}
      setStatus(`${features.length.toLocaleString()} facilities · latest record per facility${skipped?` · ${skipped.toLocaleString()} without a usable country`:""}`);
    }).catch(error=>{console.error("Data center map failed:",error);setStatus("Could not load the data center data");});
    return()=>{resizeObserver.disconnect();map.remove();mapRef.current=null};
  },[]);
  return <div className="relative bg-slate-950" style={{width:"100%",height:"100%",minHeight:"100dvh"}}><div ref={el} className="absolute inset-0" style={{width:"100%",height:"100%"}}/><section className="dc-header"><p>GLOBAL INFRASTRUCTURE</p><h1>Data Center Atlas</h1><span>{status}</span></section><aside className="dc-legend"><b>Water stress</b><span><i className="low"/>Low</span><span><i className="medium"/>Medium</span><span><i className="high"/>High</span><a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a></aside></div>;
}
