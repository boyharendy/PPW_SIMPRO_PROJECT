import Sidebar from '@/components/layout/Sidebar';
import Header from '@/components/layout/Header';
import RequireSession from '@/components/layout/RequireSession';
import RoleGuard from '@/components/layout/RoleGuard';
import SmoothScrollProvider from '@/components/motion/SmoothScrollProvider';
import MorphingPageTransition from '@/components/motion/MorphingPageTransition';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireSession>
    <div className="flex h-dvh lg:h-screen overflow-hidden bg-[#F5F7FB]">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 h-dvh lg:h-screen overflow-x-clip">
        <Header />
        <SmoothScrollProvider mode="container" className="flex-1 p-4 sm:p-6 overflow-y-auto overflow-x-hidden custom-scrollbar">
          <RoleGuard>
            <MorphingPageTransition>
              {children}
            </MorphingPageTransition>
          </RoleGuard>
        </SmoothScrollProvider>
      </div>
    </div>
    </RequireSession>
  );
}
