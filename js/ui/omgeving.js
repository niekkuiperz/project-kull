// W-011: de testomgeving moet er onmiskenbaar anders uitzien, al op het
// inlogscherm, zodat niemand daar echte ontvangsten invoert.
export function markeerOmgeving(omgeving) {
  const test = omgeving === 'test';
  document.body.classList.toggle('testomgeving', test);
  let balk = document.getElementById('testbalk');
  if (test && !balk) {
    balk = document.createElement('div');
    balk.id = 'testbalk';
    balk.className = 'testbalk geen-print';
    balk.setAttribute('role', 'alert');
    balk.textContent = 'TESTOMGEVING: dit is niet de echte administratie. Voer hier geen echte ontvangsten of wijzigingen in.';
    document.body.prepend(balk);
    if (!document.title.startsWith('TEST')) document.title = `TEST ${document.title}`;
  } else if (!test && balk) {
    balk.remove();
  }
}
