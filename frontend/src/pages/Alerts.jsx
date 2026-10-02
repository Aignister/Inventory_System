import { useEffect, useState } from 'react';
import { Settings } from 'lucide-react';
import Button from '../components/ui/Button';
import { Tabs } from '../components/ui/Tabs';
import { getAlertRules } from '../api/alerts';
import { hasRole } from '../lib/session';
import { SystemAlertsTab } from './SystemAlertsTab';
import { RecommendationsTab } from './RecommendationsTab';
import { AlertRulesModal } from '../components/modals/AlertRulesModal';

const TABS = [
  { value: 'system', label: 'Alertas del sistema' },
  { value: 'recommendations', label: 'Recomendaciones IA' },
];

export default function Alerts() {
  const [activeTab, setActiveTab] = useState('system');
  const [rules, setRules] = useState([]);
  const [showRules, setShowRules] = useState(false);

  const canViewRules = hasRole('ADMIN', 'MANAGER');

  const loadRules = async () => {
    try {
      const data = await getAlertRules();
      setRules(data.rules);
    } catch {
      // silencioso — las reglas son secundarias a la vista principal
    }
  };

  useEffect(() => { loadRules(); }, []);

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-text-primary">Alertas</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Alertas del sistema y recomendaciones generadas por el modelo de ML
          </p>
        </div>
        {canViewRules && (
          <Button variant="secondary" onClick={() => setShowRules(true)}>
            <Settings className="h-4 w-4" />
            Reglas de alerta
          </Button>
        )}
      </div>

      <div className="mt-6">
        <Tabs tabs={TABS} active={activeTab} onChange={setActiveTab} />
      </div>

      {activeTab === 'system' ? <SystemAlertsTab /> : <RecommendationsTab />}

      <AlertRulesModal
        isOpen={showRules}
        onClose={() => setShowRules(false)}
        rules={rules}
        onChanged={loadRules}
      />
    </div>
  );
}