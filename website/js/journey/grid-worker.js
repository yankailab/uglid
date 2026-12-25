import {buildCity} from './city.js';

self.onmessage = ({data: points}) => {
  const city = buildCity(points);
  const buffers = [];
  for (const tiles of Object.values(city.surfaces)) {
    for (const {position, color, normal} of tiles) {
      buffers.push(position.buffer, color.buffer, normal.buffer);
    }
  }
  for (const [layer] of city.layers) {
    for (const {data, index} of layer.tiles) {
      buffers.push(data.buffer);
      if (index) buffers.push(index.buffer);
    }
  }
  self.postMessage(city, buffers);
};
