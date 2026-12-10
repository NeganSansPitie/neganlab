(() => {
 const config=window.POLL_CONFIG||{},msg=document.getElementById("poll-message"),list=document.getElementById("poll-options");
 if(!config.url||!config.publishableKey){msg.textContent="Le sondage sera bientôt disponible.";return}
 const db=window.supabase.createClient(config.url,config.publishableKey),voterKey="pause-popcorn-voter";
 let voterId=localStorage.getItem(voterKey);if(!voterId){voterId=crypto.randomUUID();localStorage.setItem(voterKey,voterId)}
 let pollId,voteMarker;
 const esc=s=>String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const modal=document.getElementById("poster-modal"),modalImg=modal.querySelector("img");
 function zoom(url,title){modalImg.src=url;modalImg.alt="Affiche agrandie du film "+title;modal.showModal()}
 modal.querySelector(".modal-close").onclick=()=>modal.close();
 modal.addEventListener("click",e=>{if(e.target===modal)modal.close()});
 document.addEventListener("keydown",e=>{if(e.key==="Escape"&&modal.open)modal.close()});
 async function load(){
   const {data:poll,error}=await db.from("polls").select("id,question,vote_epoch").eq("status","published").order("created_at",{ascending:false}).limit(1).maybeSingle();
   if(error)throw error;
   if(!poll){document.getElementById("poll-title").textContent="Aucun sondage en cours";document.getElementById("poll-subtitle").textContent="Reviens bientôt pour voter pour le prochain film.";return}
   pollId=poll.id;voteMarker="pause-popcorn-voted-"+pollId+"-"+Number(poll.vote_epoch||0);document.getElementById("poll-title").textContent=poll.question;
   const {data:results,error:e}=await db.rpc("poll_results",{p_poll_id:pollId});if(e)throw e;
   const {data:options,error:o}=await db.from("poll_options").select("id,title,release_year,genre,synopsis,ambiance,image_url,aspect_ratio").eq("poll_id",pollId);if(o)throw o;
   const resultMap=new Map((results||[]).map(r=>[r.option_id,r]));
   const sorted=(options||[]).map(x=>({...x,...(resultMap.get(x.id)||{vote_count:0,total_votes:0})})).sort((a,b)=>Number(b.vote_count)-Number(a.vote_count));
   const total=Number(results?.[0]?.total_votes||0),hasVoted=localStorage.getItem(voteMarker)==="1";
   document.getElementById("poll-subtitle").textContent=total+" réponse"+(total>1?"s":"")+" · Résultats en direct";
   list.innerHTML=sorted.map((x,i)=>{const count=Number(x.vote_count||0),pct=total?Math.round(count*100/total):0,year=x.release_year?" ("+esc(x.release_year)+")":"";
    return '<article class="movie-card"><button class="poster-zoom" type="button" aria-label="Agrandir l’affiche de '+esc(x.title)+'"><img class="movie-poster" style="--poster-ratio:'+(x.aspect_ratio==="9:16"?"9 / 16":"1 / 1")+'" src="'+esc(x.image_url)+'" alt="Affiche de '+esc(x.title)+'"></button><div class="movie-info"><div class="movie-title">'+(i+1)+'. '+esc(x.title)+year+'</div><span class="movie-genre">'+esc(x.genre)+'</span><p class="movie-synopsis">'+esc(x.synopsis)+'</p><p class="movie-ambiance"><strong>Ambiance :</strong> '+esc(x.ambiance)+'</p><div class="movie-meta"><span>'+count+' vote'+(count>1?"s":"")+'</span><span class="movie-percent">'+pct+' %</span></div><div class="vote-bar"><div class="vote-fill" style="width:'+pct+'%"></div></div>'+(hasVoted?'':'<div class="vote-action"><button class="poll-button" data-option="'+esc(x.id)+'">Voter pour ce film</button></div>')+'</div></article>'
   }).join("");
   list.querySelectorAll(".poster-zoom").forEach((b,i)=>b.onclick=()=>zoom(sorted[i].image_url,sorted[i].title));
   list.querySelectorAll("button[data-option]").forEach(b=>b.onclick=async()=>{b.disabled=true;const {error}=await db.rpc("cast_poll_vote",{p_option_id:b.dataset.option,p_voter_id:voterId});if(error){const detail=String(error.message||"");msg.textContent=detail.includes("duplicate")||detail.includes("poll_votes_poll_ip_unique")?"Une personne a déjà voté depuis cette adresse pour ce sondage.":"Le vote n'a pas pu être enregistré.";b.disabled=false;return}localStorage.setItem(voteMarker,"1");msg.textContent="Merci, ton vote a été pris en compte !";await load()});
 }
 load().catch(e=>{console.error(e);msg.textContent="Impossible de charger le sondage ou les règles de vote ne sont pas encore installées."});
 setInterval(()=>load().catch(()=>{}),15000);
})();
