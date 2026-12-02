import React, { useMemo, useState } from 'react';
import { Check, Copy, Sparkles, Tag, Hash, ListVideo } from 'lucide-react';
import { generateViralMetadata } from '../engine/metadataGenerator';
import { MotionProject, PlatformSeoPackage } from '../types/motion';

interface MetadataViewProps {
  project: MotionProject;
}

export const MetadataView: React.FC<MetadataViewProps> = ({ project }) => {
  const report = useMemo(() => generateViralMetadata(project), [project]);
  const [activePlatform, setActivePlatform] = useState<PlatformSeoPackage['platform']>('tiktok');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const currentPkg =
    report.packages.find((p) => p.platform === activePlatform) || report.packages[0];

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-8 space-y-8">
      {/* Header Summary */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#232836] pb-6">
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#F5A623]">পোস্ট-ভিডিও SEO ও ডিস্ট্রিবিউশন প্যাক</p>
          <h1 className="text-2xl md:text-3xl font-bold text-slate-100 text-balance">
            ভাইরাল মেটাডাটা ও SEO জেনারেটর
          </h1>
          <div className="flex flex-wrap items-center gap-3 text-sm text-slate-400">
            <span>ভিডিও: {project.title}</span>
            <span aria-hidden="true">·</span>
            <span>দৃশ্য: <span className="tabular-nums text-slate-200">{project.scenes.length}টি</span></span>
            <span aria-hidden="true">·</span>
            <span>ক্যাটাগরি: <span className="text-[#10B981] font-medium">{report.categoryBn} ({report.categoryEn})</span></span>
          </div>
          <p className="text-xs text-slate-400 max-w-2xl">{report.reasonBn}</p>
        </div>

        <button
          onClick={() => {
            const fullPack = report.packages
              .map(
                (p) =>
                  `=== ${p.platformLabel} ===\nTitle: ${p.title}\n\nDescription:\n${p.description}\n\nTags: ${p.tags}\n\nHashtags: ${p.hashtags}`
              )
              .join('\n\n------------------------------\n\n');
            handleCopy('all_platforms', fullPack);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F5A623] text-[#0F1117] text-sm font-semibold hover:bg-[#FBBF24] transition-colors whitespace-nowrap shrink-0"
        >
          {copiedKey === 'all_platforms' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          <span>{copiedKey === 'all_platforms' ? 'সব প্ল্যাটফর্ম কপি হয়েছে' : 'সব ৫ প্ল্যাটফর্ম Copy করুন'}</span>
        </button>
      </div>

      {/* Platform Switcher */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-[#181B24] border border-[#232836] rounded-xl w-fit">
        {report.packages.map((pkg) => {
          const active = pkg.platform === activePlatform;
          return (
            <button
              key={pkg.platform}
              onClick={() => setActivePlatform(pkg.platform)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#F5A623] text-[#0F1117] font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-[#222734]'
              }`}
            >
              {pkg.platformLabel}
            </button>
          );
        })}
      </div>

      {/* Active Platform Package */}
      <div className="bg-[#181B24] border border-[#232836] rounded-2xl p-6 space-y-6">
        <div className="flex items-center justify-between border-b border-[#232836] pb-4">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-[#F5A623]" />
            <h2 className="text-xl font-bold text-white">{currentPkg.platformLabel} SEO প্যাক</h2>
          </div>
          <span className="text-xs text-slate-400">
            Tags: কমা (,) আলাদা · Hashtags: শুধু স্পেস (কমা ছাড়া)
          </span>
        </div>

        {/* Title */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-sm font-semibold text-slate-200">
              {currentPkg.platform === 'yt_short'
                ? 'Punchy Shorts Title (60 অক্ষরের কম)'
                : 'ভাইরাল টাইটেল / হুক'}
            </label>
            <button
              onClick={() => handleCopy(`${currentPkg.platform}_title`, currentPkg.title)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#222734] hover:bg-[#2C3344] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              {copiedKey === `${currentPkg.platform}_title` ? (
                <Check className="w-3.5 h-3.5 text-[#10B981]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedKey === `${currentPkg.platform}_title` ? 'Copied' : 'Copy Title'}</span>
            </button>
          </div>
          <div className="p-3.5 rounded-xl bg-[#0F1117] border border-[#232836] text-base font-semibold text-[#FDE68A]">
            {currentPkg.title}
          </div>
        </div>

        {/* Description */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-sm font-semibold text-slate-200 flex items-center gap-2">
              <ListVideo className="w-4 h-4 text-slate-400" />
              <span>বর্ণনা / Description {currentPkg.chapters ? '(অটো Chapters সহ)' : ''}</span>
            </label>
            <button
              onClick={() => handleCopy(`${currentPkg.platform}_desc`, currentPkg.description)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#222734] hover:bg-[#2C3344] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              {copiedKey === `${currentPkg.platform}_desc` ? (
                <Check className="w-3.5 h-3.5 text-[#10B981]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedKey === `${currentPkg.platform}_desc` ? 'Copied' : 'Copy Description'}</span>
            </button>
          </div>
          <pre className="p-4 rounded-xl bg-[#0F1117] border border-[#232836] text-sm text-slate-200 whitespace-pre-wrap font-sans leading-relaxed">
            {currentPkg.description}
          </pre>
        </div>

        {/* Tags (Comma Separated) & Hashtags (Space Separated, NO commas) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-semibold text-slate-200 flex items-center gap-2">
                <Tag className="w-4 h-4 text-[#F5A623]" />
                <span>Tags (STRICTLY কমা-সেপারেটেড)</span>
              </label>
              <button
                onClick={() => handleCopy(`${currentPkg.platform}_tags`, currentPkg.tags)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#222734] hover:bg-[#2C3344] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                {copiedKey === `${currentPkg.platform}_tags` ? (
                  <Check className="w-3.5 h-3.5 text-[#10B981]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === `${currentPkg.platform}_tags` ? 'Copied' : 'Copy Tags'}</span>
              </button>
            </div>
            <div className="p-3.5 rounded-xl bg-[#0F1117] border border-[#232836] text-sm text-slate-300 font-mono leading-relaxed break-words">
              {currentPkg.tags}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-semibold text-slate-200 flex items-center gap-2">
                <Hash className="w-4 h-4 text-[#10B981]" />
                <span>Hashtags (কমা ছাড়া শুধু স্পেস)</span>
              </label>
              <button
                onClick={() => handleCopy(`${currentPkg.platform}_hashtags`, currentPkg.hashtags)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#222734] hover:bg-[#2C3344] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                {copiedKey === `${currentPkg.platform}_hashtags` ? (
                  <Check className="w-3.5 h-3.5 text-[#10B981]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === `${currentPkg.platform}_hashtags` ? 'Copied' : 'Copy Hashtags'}</span>
              </button>
            </div>
            <div className="p-3.5 rounded-xl bg-[#0F1117] border border-[#232836] text-sm text-[#34D399] font-mono leading-relaxed break-words">
              {currentPkg.hashtags}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
