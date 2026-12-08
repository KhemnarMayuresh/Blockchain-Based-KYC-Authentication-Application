import { useState } from 'react';
import 'bootstrap/dist/css/bootstrap.min.css';
import { Spinner } from 'react-bootstrap';
import './App.css';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';

import Menubar from './components/page-components/navgiationBar';
import Footer from './components/page-components/footer';

import Login from './pages/login';
import Home from './pages/customer/home';
import AuthorityLogin from './pages/authority/authoritylogin';
import AuthorityHomePage from './pages/authority/authorityhomepage';
import AdminPortal from './pages/admin/adminportal';
import VerifyDocument from './pages/verify/verifydocument';

function App() {
  const [loading, setLoading] = useState(false);

  return (
    <Router>
      <div className="App kyc-app-shell">
        <ToastContainer autoClose={4000} limit={3} theme="dark" />
        <header className="App-header">
          <Menubar />
        </header>
        <div className={loading ? 'pageData loading-div' : 'pageData'}>
          <div className={loading ? 'loading-bar-center' : 'hide'}>
            <Spinner animation="border" role="status" variant="info">
              <span className="visually-hidden">Loading...</span>
            </Spinner>
          </div>
          <Routes>
            <Route path="/" element={<Login loading={loading} setLoading={setLoading} />} />
            <Route path="/home" element={<Home loading={loading} setLoading={setLoading} />} />
            <Route path="/authority/login" element={<AuthorityLogin loading={loading} setLoading={setLoading} />} />
            <Route path="/authority/home" element={<AuthorityHomePage loading={loading} setLoading={setLoading} />} />
            <Route path="/admin" element={<AdminPortal loading={loading} setLoading={setLoading} />} />
            <Route path="/verify" element={<VerifyDocument loading={loading} setLoading={setLoading} />} />
            <Route path="*" element={<div className="container py-5">Page not found</div>} />
          </Routes>
        </div>
        <footer className="kyc-footer">
          <Footer />
        </footer>
      </div>
    </Router>
  );
}

export default App;
