import { corsPreflight } from '@/lib/cors';
import { collectSubmission } from './collector';

export function OPTIONS() {
  return corsPreflight({
    'Access-Control-Allow-Headers':
      'Content-Type, X-Umami-Cache, X-Umami-Hostname, X-Umami-Website-Id',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  });
}

export function POST(request: Request) {
  return collectSubmission(request, null);
}
