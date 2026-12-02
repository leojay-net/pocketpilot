import { LogoMark } from './Logo';

export function NotDeployed() {
  return (
    <section className="card">
      <div className="empty">
        <div className="empty__art"><LogoMark size={48} /></div>
        <h1 className="empty__title">Not connected to the network yet</h1>
        <p>This build has no deployed contracts. Run the deploy script, then rebuild the app.</p>
      </div>
    </section>
  );
}
