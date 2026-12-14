/** Only the normal detective session can opt in. Other games share parts of
 * the same definition, so compare the definition itself by identity. */
export function chooseGame<T>(current:T,normal:T,pearl:T,enabled:boolean):T {
  return enabled && current===normal ? pearl : current;
}
