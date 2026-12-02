import type { Metadata } from 'next';
import ConnectedWorkspace from './connected-workspace';

export const metadata: Metadata = {
  title: 'Reports | Bridging Code and Intent',
  description: 'Review project state and draft a progress report.',
};

export default function ReportsPage() {
  return <ConnectedWorkspace />;
}
