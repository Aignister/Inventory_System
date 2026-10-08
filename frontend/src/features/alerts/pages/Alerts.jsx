import { useState } from 'react';
import { Tabs } from '../../../components/ui/Tabs';
import { AlertsTab } from '../components/AlertsTab';
import { RulesTab } from '../components/RulesTab';
import { RecommendationsTab } from '../components/RecommendationsTab';

export default function Alerts() {
  const [activeTab, setActiveTab] = useState('alerts');
  const [summary, setSummary] = useState(null);

  const tabs = [
    { value: 'alerts', label: summary?.open_total ? `Alertas (${summary.open_total})` : 'Alertas' },
    { value: 'rules', label: 'Reglas' },
    { value: 'recommendations', label: 'Recomendaciones IA' },
  ];

  return (
    <div>
      <div>
        <h1 className="text-lg font-semibold text-text-primary">Alertas</h1>
        <p className="mt-1 text-sm text-text-secondary">
          Situaciones del inventario que requieren atención, reglas propias y recomendaciones del modelo de ML
        </p>
      </div>

      <div className="mt-6">
        <Tabs tabs={tabs} active={activeTab} onChange={setActiveTab} />
      </div>

      {activeTab === 'alerts' && <AlertsTab onSummary={setSummary} />}
      {activeTab === 'rules' && <RulesTab />}
      {activeTab === 'recommendations' && <RecommendationsTab />}
    </div>
  );
}
