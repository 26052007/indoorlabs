import type { Metadata } from 'next';
import ProLoader from '@/components/pro/ProLoader';

export const metadata: Metadata = {
  title: 'Pro Mode · INDOORLABS',
  description: 'Write, assemble and step through 8086 programs with live registers, flags and memory.',
};

export default function ProPage() {
  return <ProLoader />;
}
