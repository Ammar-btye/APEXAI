const el = id => document.getElementById(id);
const colors = {
  Cyan:'#009ab9', Blue:'#2065ff', Violet:'#9245ff', Pink:'#ed168c',
  Red:'#f32335', Orange:'#ff7400', Yellow:'#ffd400', Green:'#00bf62'
};
const map = document.querySelector('.track-map');
let selected = 'Cyan';
try {
  const saved = window.localStorage.getItem('apexCarColor') ?? window.localStorage.getItem('demoCarColor');
  if (Object.hasOwn(colors, saved)) selected = saved;
} catch { /* Storage may be disabled. */ }

function setColor(name) {
  map.style.setProperty('--player-color', colors[name]);
  el('color-name').textContent = name;
}
for (const [name, color] of Object.entries(colors)) {
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = 'car-color';
  input.title = name;
  input.setAttribute('aria-label', name);
  input.style.setProperty('--swatch', color);
  input.checked = name === selected;
  input.onchange = () => {
    setColor(name);
    try { window.localStorage.setItem('apexCarColor', name); } catch { /* Session only. */ }
  };
  el('car-colors').append(input);
}
setColor(selected);
const key = el('car-key');
document.addEventListener('click', event => {
  if (key.open && !key.contains(event.target)) key.open = false;
});
key.addEventListener('keydown', event => {
  if (event.key === 'Escape' && key.open) {
    key.open = false;
    key.querySelector('summary').focus();
  }
});
