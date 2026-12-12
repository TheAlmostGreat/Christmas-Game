import { Links, Meta, Outlet, Scripts } from 'react-router';
import { Provider } from 'react-redux';
import { store } from '@/store/store';
import '@fontsource/fredoka/latin-400.css';
import '@fontsource/fredoka/latin-600.css';
import '@fontsource/luckiest-guy/latin-400.css';
import './styles/tournament.css';

export default function Root(): React.ReactNode {
    return (
        <html lang="en">
            <head>
                <meta charSet="utf-8" />
                <meta name="viewport" content="width=device-width, initial-scale=1" />
                <meta name="description" content="A Christmas party game tournament." />
                <title>Crazy Mini Christmas</title>
                <Meta />
                <Links />
            </head>
            <body>
                <Provider store={store}><Outlet /></Provider>
                <Scripts />
            </body>
        </html>
    );
}
