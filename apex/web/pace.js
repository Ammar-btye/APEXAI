export function renderPace(times = [], pattern) {
  const byId = id => document.getElementById(id);
  byId('pace').hidden = !times.length;
  byId('pace-pattern').textContent = times.length ? pattern ?? 'Learning your pace' : '';
  const list = byId('lap-times');
  const key = JSON.stringify(times);
  if (list.dataset.key !== key) {
    list.dataset.key = key;
    list.replaceChildren(...times.map(({lap,ms,deltaMs},index)=>{
      const row = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = index ? 'Lap '+lap : 'Best · L'+lap;
      const gap = document.createElement('small');
      gap.textContent = index ? '+'+(deltaMs/1000).toFixed(3)+' s' : 'Reference';
      row.append(label,(ms/1000).toFixed(3)+' s',gap);
      return row;
    }));
  }
}
