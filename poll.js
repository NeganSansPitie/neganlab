(() => {
 const config=window.POLL_CONFIG||{}, msg=document.getElementById("poll-message"), list=document.getElementById("poll-options");
 if(!config.url||!config.publishableKey){msg.textContent="Le sondage sera bientôt disponible.";return}
 const db=window.supabase.createClient(config.url,config.publishableKey);
 const voterKey="pause-popcorn-voter";
 let voterId=localStorage.getItem(voterKey);if(!voterId){voterId=crypto.randomUUID();localStorage.setItem(voterKey,voterId)}
 let pollId;
 const esc=s=>String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 async function load(){
   const {data:poll,error}=await db.from("polls").select("id,question").eq("status","published").order("created_at",{ascending:false}).limit(1).maybeSingle();
   if(error)throw error;if(!poll){document.getElementById("poll-title").textContent="Aucun sondage en cours";document.getElementById("poll-subtitle").textContent="Reviens bientôt pour voter pour le prochain film.";return}
   pollId=poll.id;document.getElementById("poll-title").textContent=poll.question;
   const {data:rows,error:e}=await db.rpc("poll_results",{p_poll_id:pollId});if(e)throw e;
   const {data:options,error:o}=await db.from("poll_options").select("id,title,image_url,aspect_ratio").eq("poll_id",pollId);
   if(o)throw o;
   const results=new Map((rows||[]).map(r=>[r.option_id,r]));
   const sorted=(options||[]).map(x=>({...x,...(results.get(x.id)||{vote_count:0,total_votes:0})})).sort((a,b)=>Number(b.vote_count)-Number(a.vote_count));
   const total=Number(rows?.[0]?.total_votes||0), hasVoted=localStorage.getItem("pause-popcorn-voted-"+pollId)==="1";
   document.getElementById("poll-subtitle").textContent=total+" réponse"+(total>1?"s":"")+" · Résultats en direct";
   list.innerHTML=sorted.map((x,i)=>{const count=Number(x.vote_count||0),pct=total?Math.round(count*100/total):0;return '<article class="movie-card"><img class="movie-poster" style="--poster-ratio:'+(x.aspect_ratio==="9:16"?"9 / 16":"1 / 1")+'" src="'+esc(x.image_url)+'" alt="Affiche de '+esc(x.title)+'"><div class="movie-info"><div class="movie-title">'+esc(x.title)+'</div><div class="movie-meta"><span>'+count+' vote'+(count>1?"s":"")+'</span><span class="movie-percent">'+pct+' %</span></div><div class="vote-bar"><div class="vote-fill" style="width:'+pct+'%"></div></div>'+(hasVoted?'':'<div class="vote-action"><button class="poll-button" data-option="'+esc(x.id)+'">Voter pour ce film</button></div>')+'</div></article>'}).join("");
   list.querySelectorAll("button[data-option]").forEach(b=>b.onclick=async()=>{b.disabled=true;const {error}=await db.rpc("cast_poll_vote",{p_option_id:b.dataset.option,p_voter_id:voterId});if(error){msg.textContent=error.message.includes("duplicate")?"Tu as déjà voté pour ce sondage.":"Le vote n'a pas pu être enregistré.";b.disabled=false;return}localStorage.setItem("pause-popcorn-voted-"+pollId,"1");msg.textContent="Merci, ton vote a été pris en compte !";await load()});
 }
 load().catch(e=>{console.error(e);msg.textContent="Impossible de charger le sondage pour le moment."});
 setInterval(()=>load().catch(()=>{}),15000);
})();
