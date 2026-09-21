import { Construction } from 'lucide-react';

export const ComingSoon = ({ title }) => {
  return (
    <div className="flex h-[60vh] flex-col items-center justify-center text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-bg-elevated">
        <Construction className="h-6 w-6 text-text-secondary" />
      </div>
      <h1 className="text-lg font-semibold text-text-primary">{title}</h1>
      <p className="mt-1.5 text-sm text-text-secondary">
        Este módulo está en construcción — próximamente
      </p>
    </div>
  );
};