import { createContext, useContext, useEffect, useState, lazy, Suspense } from 'react';
import { api, usePath, match, navigate, Toasts } from './lib/api.jsx';
import { Spinner } from './components/ui.jsx';
import Login from './pages/Login.jsx';
import Library from './pages/Library.jsx';

const BookEditor = lazy(() => import('./pages/BookEditor.jsx'));
const History = lazy(() => import('./pages/History.jsx'));
const Preview = lazy(() => import('./pages/Preview.jsx'));
const People = lazy(() => import('./pages/People.jsx'));
const IndexTerms = lazy(() => import('./pages/IndexTerms.jsx'));

const Ctx = createContext(null);
export const useMe = () => useContext(Ctx);

export default function App() {
  const path = usePath();
  const [me, setMe] = useState(undefined);
  const refresh = () => api.get('/api/me').then((r) => setMe(r.user)).catch(() => setMe(null));
  useEffect(() => { refresh(); }, []);
  useEffect(() => { if (me === null && path !== '/entrar') navigate('/entrar', { replace: true }); }, [me, path]);
  if (me === undefined) return <Spinner />;
  if (!me) return <><Login onLogin={refresh} /><Toasts /></>;

  let page = null, m;
  if ((m = match('/livro/:id/capitulo/:nid/historico', path))) page = <History bookId={+m.id} nodeId={+m.nid} />;
  else if ((m = match('/livro/:id/capitulo/:nid', path))) page = <BookEditor bookId={+m.id} nodeId={+m.nid} />;
  else if ((m = match('/livro/:id/previa', path))) page = <Preview bookId={+m.id} />;
  else if ((m = match('/livro/:id/indice', path))) page = <IndexTerms bookId={+m.id} />;
  else if ((m = match('/livro/:id/pessoas', path))) page = <People bookId={+m.id} />;
  else if ((m = match('/livro/:id', path))) page = <BookEditor bookId={+m.id} />;
  else if (path.startsWith('/pessoas')) page = <People />;
  else { if (path === '/entrar') navigate('/', { replace: true }); page = <Library />; }

  return (
    <Ctx.Provider value={{ me, refresh, setMe }}>
      <Suspense fallback={<Spinner />}>{page}</Suspense>
      <Toasts />
    </Ctx.Provider>
  );
}
