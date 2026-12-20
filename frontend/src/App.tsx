import { useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ToastProvider } from './components/ui/Toast';
import AdminDashboard from './pages/AdminDashboard';
import AppHome from './pages/AppHome';
import DonorInventory from './pages/DonorInventory';
import Landing from './pages/Landing';
import NotFound from './pages/NotFound';
import ShelterRequests from './pages/ShelterRequests';
import VolunteerDelivery from './pages/VolunteerDelivery';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <ScrollToTop />
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/app" element={<AppHome />} />
          <Route path="/app/donations" element={<DonorInventory />} />
          <Route path="/app/requests" element={<ShelterRequests />} />
          <Route path="/app/deliveries" element={<VolunteerDelivery />} />
          <Route path="/app/admin" element={<AdminDashboard />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </ToastProvider>
    </BrowserRouter>
  );
}
