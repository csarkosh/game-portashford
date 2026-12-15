import { expect, it } from "vitest";
import { contactHistory } from "../../src/highwayVerge/contact.js";

function motion(fps: number) {
  const history = contactHistory(2);
  const positions = new Float32Array([0,0,0,1e6,0,1e6]);
  for(let i=0;i<=fps;i++){
    positions[0]=3*i/fps;
    positions[2]=-2*i/fps;
    history.update(i/fps,positions);
  }
  return {history,positions};
}

it("tracks travel independent of frame rate, leaving empty slots clear", () => {
  const {history} = motion(30);
  expect(history.packed).toEqual(motion(120).history.packed);
  const key = history.packed[0]!;
  expect((key & 2047)-1024).toBeCloseTo(479,0);
  expect((key >> 11)-1024).toBeCloseTo(-319,0);
  expect(history.packed[1]).toBe(0);
});

it("relaxes after contact and resets across teleports or clock wrap", () => {
  const {history,positions}=motion(60);
  for(let i=1;i<=15;i++) history.update(1+i/10,positions);
  expect(history.packed[0]).toBe(1024+2048*1024);
  positions[0]=200;
  history.update(2.6,positions);
  expect(history.packed[0]).toBe(0);
  history.update(0,positions);
  expect(history.packed[0]).toBe(0);
});
