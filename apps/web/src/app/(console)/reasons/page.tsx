import type { Metadata } from 'next';
import { ReasonsScreen } from '@/features/removal-reasons/reasons-screen';

export const metadata: Metadata = {
  title: 'Removal reasons · ModQueue',
};

export default function RemovalReasonsPage() {
  return <ReasonsScreen />;
}
