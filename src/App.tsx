import { useAgent } from './hooks/useAgent';
import { MapView } from './components/MapView';
import { ChatPanel } from './components/ChatPanel';
import './App.css';

function App() {
  const { messages, geoData, isRunning, activeToolName, sendMessage } = useAgent();

  return (
    <div className="app-layout">
      <MapView geoData={geoData} />
      <ChatPanel
        messages={messages}
        isRunning={isRunning}
        activeToolName={activeToolName}
        onSend={sendMessage}
      />
    </div>
  );
}

export default App;
