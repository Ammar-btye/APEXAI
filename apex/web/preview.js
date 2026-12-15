import { tracks, displayTrack, setupEngineer, briefing } from './track.js';

const selector = document.getElementById('track-select');
for (const t of tracks.values()) {
  const option = document.createElement('option');
  option.value = t.id;
  option.textContent = t.country+' — '+t.name;
  selector.append(option);
}
setupEngineer();

function preview(track) {
  displayTrack(track.id);
  briefing('Preview / '+track.city,track.name,
    'You’re viewing the '+(track.length/1000).toFixed(3)+' km layout. The chequered marker shows the start and finish.',
    ['No car is connected to this preview. Lap times and driver inputs are empty.',
      'During a live lap, I’ll call out shift lights and sustained brake and throttle overlap.',
      'Once you have a valid reference lap, I can compare your braking points, gears and throttle timing.']);
}
selector.onchange = () => preview(tracks.get(Number(selector.value)));
preview(tracks.get(0));
