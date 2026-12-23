// Portable UI adapted from the approved Wix Studio 2 Prospecting Workspace.

import { Sparkles, ArrowRight } from "lucide-react";

export function StatusBadge({ stage = "New" }) {
	return (
		<span className="pilot-status" data-stage={stage}>
			{stage}
		</span>
	);
}

export function ProspectingAssistant({
	profile,
	prompt,
	setPrompt,
	mode,
	run,
	disabled,
	children,
}) {
	const targets = [
		...new Set(
			profile.targets
				.split(",")
				.map((t) => t.trim())
				.filter(Boolean),
		),
	];
	return (
		<section className="pilot-assistant advisor" id="advisor" aria-label="Prospecting assistant">
			<div className="pilot-assistant-head">
				<div className="pilot-ai-icon">
					<Sparkles />
				</div>
				<div>
					<h2>AI Prospecting Assistant</h2>
					<p>Build a shortlist, compare prospects or sharpen your next email.</p>
				</div>
				<span className="pilot-assistant-label">{mode}</span>
			</div>
			<form
				className="pilot-prompt brief"
				onSubmit={(e) => {
					e.preventDefault();
					if (prompt.trim()) {
						run(prompt.trim());
					}
				}}
			>
				<label htmlFor="prospect-prompt">How can I help today?</label>
				<input
					id="prospect-prompt"
					required
					minLength={4}
					maxLength={400}
					disabled={disabled}
					value={prompt}
					onChange={(e) => setPrompt(e.target.value)}
					placeholder={"Find " + (targets[0] || "businesses") + " near Fairfax, VA"}
				/>
				<button type="submit" className="primary" disabled={disabled}>
					Ask assistant <ArrowRight />
				</button>
			</form>
			{targets.length > 0 && (
				<div className="pilot-suggestions">
					<span>Quick starts</span>
					{targets.map((t) => (
						<button
							key={t}
							disabled={disabled}
							type="button"
							onClick={() => {
								setPrompt("Find " + t + (profile.geography ? " in " + profile.geography : ""));
								document.getElementById("prospect-prompt")?.focus();
							}}
						>
							{t}
						</button>
					))}
				</div>
			)}
			{children}
		</section>
	);
}
