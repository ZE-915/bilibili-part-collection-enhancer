/* 在页面环境里运行：读 __INITIAL_STATE__ 里的视频数据，
   只挑需要的字段发回内容脚本（分P时长、合集 ugc_season、当前视频编号）。
   内容脚本和页面是隔离的，直接读不到这些数据，所以需要这一步。 */
(function () {
    const videoData = window.__INITIAL_STATE__?.videoData;
    if (!videoData) return;
    const episodes = (videoData.ugc_season?.sections || []).flatMap(section =>
        (section.episodes || []).map(ep => ({
            bvid: ep.bvid,
            aid: ep.aid,
            arc: { duration: ep.arc?.duration },
            duration: ep.duration,
            page: { duration: ep.page?.duration },
        })));
    window.postMessage({
        type: 'bili-enhancer-page-data',
        videoData: {
            bvid: videoData.bvid,
            aid: videoData.aid,
            pages: Array.isArray(videoData.pages)
                ? videoData.pages.map(page => ({ duration: page.duration }))
                : undefined,
            ugc_season: episodes.length ? { sections: [{ episodes }] } : undefined,
        },
    }, window.location.origin);
})();
