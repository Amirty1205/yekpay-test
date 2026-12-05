
import { Navigate, Outlet, Route, Routes, useMatch } from "react-router-dom";
import OverviewHeader from './components/OverviewHeader/OverviewHeader';
import DevelopmentControlPanel from './components/DevelopmentControlPanel/DevelopmentControlPanel';
import TransactionRoute from './components/TransactionRoute/TransactionRoute';
import TransactionsSection from './components/TransactionsSection/TransactionsSection';

function TransactionsLayout() {
  const isDetailsRoute = Boolean(useMatch("/transactions/:id"));

  return (
    <main>
      <OverviewHeader />
      {import.meta.env.DEV && <DevelopmentControlPanel />}
      <div hidden={isDetailsRoute}>
        <TransactionsSection />
      </div>
      <Outlet />
    </main>
  );
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/transactions" replace />} />
      <Route path="/transactions" element={<TransactionsLayout />}>
        <Route index element={null} />
        <Route path=":id" element={<TransactionRoute />} />
      </Route>
      <Route path="*" element={<Navigate to="/transactions" replace />} />
    </Routes>
  );
}

export default App;
