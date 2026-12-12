import { useEffect, useRef } from 'react';
import { createCat } from './catSim.js';

export default function SiteCat() {
  const ref = useRef(null);
  useEffect(() => createCat(ref.current), []);
  return <canvas id="siteCatCvs" ref={ref} aria-hidden="true" />;
}
