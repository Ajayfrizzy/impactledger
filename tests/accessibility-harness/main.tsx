/// <reference types="vite/client" />
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './app/App';
import './app/styles.css';
import { reset, release } from './controller';
import { scenarioNames, type Scenario } from './scenarios';
import { invoke } from './bridge';
const root = createRoot(document.getElementById('root')!);
function mount() {
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
const controls = document.getElementById('harness-controls')!;
controls.innerHTML =
  '<h1>Fictional local accessibility harness</h1><p>No Forge/Jira connection. Fixture capabilities are not authorization evidence.</p><label for="scenario">Scenario</label><select id="scenario"></select><button id="release">Release held responses</button><button id="unsupported">Probe unsupported call</button><p id="diagnostic" role="status"></p>';
const select = document.getElementById('scenario') as HTMLSelectElement;
for (const value of scenarioNames) select.add(new Option(value, value));
select.onchange = () => {
  root.render(null);
  reset(select.value as Scenario);
  setTimeout(mount, 0);
};
document.getElementById('release')!.onclick = release;
document.getElementById('unsupported')!.onclick = () => {
  void invoke('unsupported').catch((e) => {
    document.getElementById('diagnostic')!.textContent = String(e);
  });
};
mount();
