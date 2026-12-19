// WGS 84 anchor, height above the ellipsoid and local east/north/up offsets (m).
// For coastal sites the datum includes the local EGM96 geoid separation.
import { eiffel } from "./eiffel.js";
import { golden } from "./golden.js";
import { sydney } from "./sydney.js";

export const places = [
  {
    key:"paris", title:"Eiffel Tower", location:"Paris, France", model:eiffel,
    lat:48.85826, lon:2.2945, height:78.55, extent:6500, grid:385,
    aim:[0,0,134], point:[0,0,328], view:[113,-29,903], level:23,
    credit:"IGN France · Buildings © Ville de Paris", fact:"330 m to the antenna",
  },
  {
    key:"golden", title:"Golden Gate Bridge", location:"San Francisco, USA", model:golden,
    lat:37.819634, lon:-122.47873, height:-32.29, extent:7600, grid:385,
    aim:[18,-200,96], point:[74.6,-635.9,221], view:[322,-21,2040], level:22,
    credit:"USGS · The National Map", fact:"1,280 m main span",
  },
  {
    key:"sydney", title:"Sydney Opera House", location:"Sydney, Australia", model:sydney,
    lat:-33.85698, lon:151.215165, height:22.5, extent:5800, grid:385,
    aim:[0,0,24], point:[-13.53,15.99,65], view:[232,-24,394], level:24,
    credit:"© State of New South Wales · Spatial Services", fact:"Three groups of roof shells",
  },
  {
    key:"fuji", title:"Mount Fuji", location:"Honshu, Japan",
    lat:35.3606, lon:138.7274, height:3817.25, extent:17000, grid:513,
    aim:[0,0,0], point:[0,0,0], view:[325,-25,11800], level:19,
    credit:"Geospatial Information Authority of Japan", fact:"3,776 m above sea level",
  },
];
