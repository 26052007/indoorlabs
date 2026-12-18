import type { Metadata } from 'next';
import KitLoader from '@/components/kit/KitLoader';

export const metadata: Metadata = {
  title: 'Trainer kit · INDOORLABS',
  description: 'The 8086 trainer kit in your browser: type programs one line at a time on a 20×4 LCD, like the lab bench.',
};

export default function KitPage() {
  return <KitLoader />;
}
