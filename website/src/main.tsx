import { mountApp } from '@shared/ui/mountApp';
import '@shared/styles.css';
import { routes } from './routes';

mountApp(routes, import.meta.env.BASE_URL);
