// Home screen: single-column 672px interactive toast showcase with live ToastHost.
// evidence: plan.md, raw/src/app_page-ca4ed441dbbf6f32.js, screens/inventory.json
import { useState } from 'react';
import { Banner } from '../components/banner/banner.jsx';
import { Hero } from '../components/hero/hero.jsx';
import { InstallBar } from '../components/code-block/codeBlock.jsx';
import {
  CourseSection,
  ExpandSection,
  OtherSection,
  PositionSection,
  TypesSection,
  UsageSection,
} from '../components/demo-section/demoSection.jsx';
import { Footer } from '../components/footer/footer.jsx';
import { ToastHost } from '../components/toast/toastHost.jsx';
import './home.css';

export function Home() {
  const [expand, setExpand] = useState(false);
  const [position, setPosition] = useState('bottom-right');
  const [richColors, setRichColors] = useState(false);
  const [closeButton, setCloseButton] = useState(false);

  return (
    <div className="homepage-shell">
      <Banner />
      <div className="homepage-wrapper">
        <main className="homepage-container">
          <Hero />
          <div className="homepage-content">
            <InstallBar />
            <UsageSection />
            <TypesSection />
            <PositionSection position={position} setPosition={setPosition} />
            <ExpandSection expand={expand} setExpand={setExpand} />
            <OtherSection setRichColors={setRichColors} setCloseButton={setCloseButton} />
            <CourseSection />
          </div>
        </main>
        <Footer />
        <ToastHost
          position={position}
          expand={expand}
          richColors={richColors}
          closeButton={closeButton}
        />
      </div>
    </div>
  );
}
