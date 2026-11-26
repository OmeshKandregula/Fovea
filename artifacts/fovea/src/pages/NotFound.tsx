import { Link } from "react-router-dom";

const NotFound = () => (
  <div className="min-h-full grid place-items-center px-6 py-24 text-center">
    <div>
      <div className="eyebrow mb-3">404</div>
      <h1 className="font-display text-4xl md:text-5xl font-normal m-0">
        This page <em className="italic font-medium">wandered off</em>.
      </h1>
      <p className="text-text-2 mt-4">The link may be old, or the item was deleted.</p>
      <Link to="/"
        className="inline-flex items-center mt-8 px-6 py-3 rounded-full text-sm font-medium"
        style={{ background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }}>
        Back to home
      </Link>
    </div>
  </div>
);

export default NotFound;
