// Elapsed seconds. Each shot keeps its length if the opening hold changes.
export const descentStart=2, descentEnd=descentStart+3;
export const morphStart=descentStart+1.46;
export const returnStart=descentEnd+40, returnEnd=returnStart+2;
export const duration=returnEnd+2;

// Map elapsed seconds to the authored flight keyframes.
export const cityStart=17, cityEnd=65.3;
const rate=(cityEnd-cityStart)/(returnStart-descentEnd);
export function sceneTime(t) {
  if (t<=descentStart) return 0;
  if (t<descentEnd) {
    // Reserve the first half of the shot for a gentle push toward the
    // rotating sphere. Match speed at the start of the rapid descent.
    const elbow=descentStart+1.87, orbit=.775, speed=3*orbit/(elbow-descentStart);
    if(t<=elbow)return orbit*((t-descentStart)/(elbow-descentStart))**3;
    const span=descentEnd-elbow,u=(t-elbow)/span;
    return orbit+(cityStart-orbit)*u*u*(3-2*u)+span*u*(1-u)*(speed*(1-u)-rate*u);
  }
  if (t<=returnStart) return cityStart+(t-descentEnd)*rate;
  if (t<returnEnd) {
    const span=returnEnd-returnStart, u=(t-returnStart)/span;
    return cityEnd+span*rate*u+(80-cityEnd-span*rate)*u*u;
  }
  return 80;
}
